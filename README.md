# Proposal Studio

A phone-first web app (PWA) for commercial pest management proposals. You describe a job the way you would in a text message, add photos or files if you have them, and Claude writes a customer-ready proposal with your exact prices, counts and schedule. The same quote fills a private profit worksheet, helps you answer a customer who negotiates, and becomes the kickoff sheet for the branch.

## What it does

| Area | What you get |
|---|---|
| **Chat** | One box for notes, photos, floor plans, PDFs and corrections. Claude reads them, the app shows **What I understood**, and asks one question when a price or a route could mean two things. Later messages change what they are about and leave the rest alone. |
| **Proposal** | Pages are designed for the job and as long as the job needs, from one page to a formal bid. A different design, a shorter page two or no photos is something you ask for in words. Two earlier fixed layouts are still there. |
| **Prices** | Every price, count and schedule is kept in one list with the words it came from. Unknown is not zero, and included, waived and free are different things. Arithmetic is done in whole cents by the app, never by Claude. |
| **Matches your instructions** | The finished PDF is read back and compared with what you asked for. A real contradiction holds the PDF until it is fixed, with one tap to correct it. |
| **Changes** | Rewrite or lock one section, compare two versions side by side, undo. |
| **Pictures** | Claude says what each picture shows. Food, products, packaging and stock pictures are never printed. |
| **Price & Profit** | Revenue, expenses, profit and margin from the quote and your own costs, a what-if, a manager review note and an internal PDF. Also on its own under Estimates. |
| **Negotiation Assistant** | Paste what the customer wrote. The app shows which promise would change, what it costs, and three answers with a reply you can edit. Nothing changes until you apply it, and nothing is sent. |
| **Operations handoff** | A kickoff sheet and an internal email for each site, bound to the version that was sold. No prices beyond the agreement, no margins, no negotiation. |
| **Knowledge** | Equipment prices, time standards, approved wording and past proposals. A finished proposal can be a private style reference: how it is built and written, never whose it was. |
| **Import** | A finished proposal (PDF, Word or text) becomes a new draft after you confirm what was read. |

## Claude

Claude writes every proposal and every change. The app shows whether it is connected and says so when it can't be reached; it keeps your message and sends it again. An engine on the device can write a draft without Claude, only when you choose it for that request.

- **On GitHub Pages** you paste your own API key once under Settings. It stays in this browser, goes only to Anthropic, and is left out of backups. Set a monthly limit in the Anthropic console.
- **On a server** the key stays there. See below.

**Master memory.** Your own standards and knowledge are not in this repository. They come as an encrypted file (`public/private-pack.enc.json`) that opens on the device with your passcode, or as the `MASTER_MEMORY` variable on a server. Once loaded, they go along with every request that plans, designs, writes or answers.

## Privacy

- Proposals, customers and costs are stored in this browser. They are **not synced and not encrypted by the app**. Use Settings › Backup. Private costs, reviews and negotiations are left out of that file.
- Nothing goes to Claude before you allow it. Your costs, margins, targets and notes are never part of a request, and never part of a customer document. Tests look for them in both.
- There are no public links, and the app sends nothing to customers by itself.

## Run it

```bash
npm install
npm run dev                  # http://localhost:3000
npm run lint                 # type check
npm test                     # calculations, wording, documents, storage, PDF inspection
bash scripts/build-pages.sh  # static version in ./out
node scripts/serve-pages.cjs 3200   # http://localhost:3200/Aa/
```

### Tests in a real browser

`scripts/live/run.mjs` uses the built app like a person would, downloads the PDFs and checks them against the request. Every customer and price in it is made up.

```bash
node scripts/live/run.mjs --engine=claude      # real Claude, needs PROPOSAL_STUDIO_TEST_KEY
node scripts/live/run.mjs --engine=offline     # the engine on the device, no requests
node scripts/live/run.mjs --engine=simulated   # prepared answers, for rehearsing the test itself
```

The report says which of the three was used. `.github/workflows/test-engines.yml` runs the first one on GitHub.

## Publish

`.github/workflows/pages.yml` tests, builds and publishes the static version on every push to the default branch: **https://fitforever96.github.io/Aa/**. On an iPhone, open it in Safari and choose **Share › Add to Home Screen**. An open app offers the new version when there is one; drafts stay.

On a server (any Node 20+ host behind HTTPS): `npm run build && npm start`.

| Variable | Needed | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | For Claude | Stays on the server |
| `APP_ACCESS_TOKEN` | Strongly recommended | A passcode the app must send, so nobody else can spend your credit |
| `MASTER_MEMORY` | Recommended | The full text of your master memory |
| `ANTHROPIC_MODEL` | No | Defaults to `claude-opus-5-5` |

## Where things are

```
src/app/              pages, and the server routes under /api/ai
src/components/       screens and controls
src/lib/composer/     one turn of the chat: facts, writing, checks, saving
src/lib/quote/        the list of terms, charges, and the check against instructions
src/lib/design/       page plans: units, layout, drawing
src/lib/ai/           requests to Claude and their answer formats
src/lib/engine/       time, price, profit and coverage calculations
src/lib/negotiation/  reading a request, three paths, applying a change
src/lib/ops/          kickoff sheet and email
src/lib/pdf/          documents, fonts, inspection of the finished file
src/lib/db.ts         storage on the device, versions, backup
```
