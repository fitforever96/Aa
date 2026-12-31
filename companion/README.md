# The companion server (optional)

**Field Intelligence works without it.** The app reads restaurants, contracts, housing, city tickets and addresses by itself, live. Two sources answer no web page, so the app brings dated copies of them. The companion server asks these two directly:

| | Without it | With it |
|---|---|---|
| Nursing homes and hospitals (Medicare) | Michigan, copy with its date | every state, straight from Medicare |
| Federal bids (SAM.gov) | every state, copy with its date | straight from SAM.gov, if you add a key |

It is one file, `companion.mjs`. It keeps nothing, writes no log, contains no AI and never sees proposals, prices, notes or customers. Only the search fields go to it.

## What it costs

- **Cloudflare** runs it. The free plan allows 100,000 requests a day and very little computing time per request. If a search for a large state fails there, the paid plan (from $5 a month) lifts that limit.
- **SAM.gov** gives you a key for free. A personal key without a role in SAM.gov may ask only about 10 times a day, and one search asks at least twice. With a role it is about 1,000 times. When the limit is reached, the app says so. Without a key everything else still works.

## Switch it on (about 10 minutes)

1. **Choose an access code**: at least 16 letters and digits, like a password. Keep it in your password manager. Never send it to anybody or paste it into a chat.
2. **Get the file**: open `companion/companion.mjs` in the repository on GitHub and press the copy button above the code.
3. **Create the server**: sign in at [dash.cloudflare.com](https://dash.cloudflare.com), open **Workers & Pages**, choose **Create**, take the plain "Hello World" Worker, give it a name such as `field-companion` and press **Deploy**.
4. **Put the file in**: press **Edit code**, delete everything in the editor, paste, press **Deploy**.
5. **Add the code**: open the Worker's **Settings**, then **Variables and Secrets**, then **Add**. Type **Secret**, name `ACCESS_CODE`, value your access code. Press **Deploy**.
6. **Only if you want live federal bids**: sign in at [sam.gov](https://sam.gov), open **Account Details**, request a **Public API Key**. Add it in the same place as in step 5, type **Secret**, name `SAM_API_KEY`.
7. **Tell the app**: copy the Worker's address (it ends in `workers.dev`). In the app open **Settings**, **Field Intelligence**, enter the address and the access code, and press the test button. The app says what the server can do.

Do step 7 on each device you use. To switch it off, remove the address in the app, or delete the Worker.

## Only on your own computer

With [Node.js 22](https://nodejs.org) installed, open Terminal in this folder and run `ACCESS_CODE=your-code-here node companion.mjs`. The address is then `http://127.0.0.1:4327`. It works in the app on this computer only, while Terminal is open, and not in Safari.

## For whoever maintains it

`companion.mjs` is built: change `source.mjs` or the readers in `field/`, then run `node companion/build.mjs`. If the app moves to another address, set `ALLOWED_ORIGINS` (comma separated, without a path). Requests from elsewhere, without the code, larger than 4 KB or too many in a minute are refused. The limits per minute count within one running copy of the server, which on Cloudflare can be several.
