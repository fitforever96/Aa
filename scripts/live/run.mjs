/**
 * Tests the finished app the way a person uses it: opens the built site in a browser, types requests,
 * downloads the PDFs and checks what is in them.
 *
 *   node scripts/live/run.mjs --engine=claude      the real Claude API. Needs PROPOSAL_STUDIO_TEST_KEY.
 *   node scripts/live/run.mjs --engine=openai      the real OpenAI API. Needs PROPOSAL_STUDIO_OPENAI_KEY.
 *   node scripts/live/run.mjs --engine=offline     the on-device engine. No key, no calls to an AI.
 *   npx tsx scripts/live/run.mjs --engine=simulated [--ai=openai]   prepared replies, to test this script. Never counts as a live test.
 *
 * Options: --only=A,B  --out=folder  --port=3200  --parallel=2
 *          --site=https://…/Aa/   the published app instead of a local copy, without the parts that need the made-up memory
 * Build the site first with scripts/build-pages.sh.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { changedFacts, changedPieces, checkAgreement, checkJob, checkNames, checkPdf, checkPictures, checkStory, factsOf, inUnits, sharedSentences } from "./checks.mjs";
import { ACCOUNTS } from "./accounts.mjs";
import { DESK } from "./desk.mjs";
import { DEAL } from "./deal.mjs";
import { FIELD, opens } from "./field.mjs";
import { INTEL } from "./intel.mjs";
import { MAPS } from "./maps.mjs";
import { EARLIER_JOB, PASSCODE, SAMPLE_MEMORY, samplePack } from "./memory.mjs";
import { testKey } from "./key.mjs";
import { readPdf } from "./pdf.mjs";
import { EXPECT, REP, SCENARIOS } from "./scenarios.mjs";
import { STELLAR } from "./stellar.mjs";
import { writeReport } from "./report.mjs";

const { chromium, webkit, devices } = createRequire(import.meta.url)("playwright");
const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const ENGINE = arg("engine", "claude");
const PORT = Number(arg("port", "3200"));
const OUT = resolve(arg("out", `live-report/${ENGINE}`));
// A commit message can name the scenarios: [only G,H]. A part is quicker and cheaper while fixing one thing, and the report says that it is a part.
const ONLY = (arg("only", "") || (process.env.COMMIT_MESSAGE?.match(/\[only ([A-Z, ]+)\]/)?.[1] ?? "")).split(/[\s,]+/).filter(Boolean);
const PARALLEL = Math.max(1, Number(arg("parallel", "2")));
const SITE = arg("site", "");
const BASE = SITE || `http://localhost:${PORT}/Aa/`;
// The AI the app is told to use. Everything that differs between the two is here.
const AI =
  ENGINE === "openai" || arg("ai", "") === "openai"
    ? { id: "openai", name: "OpenAI", api: "https://api.openai.com/", model: /gpt-/i, requestId: "x-request-id", answerId: /"id":\s*"(resp_[^"]+)"/, made: ["sk", "proj", "simulated"].join("-"), revoked: ["sk", "proj", "revoked", "for", "testing"].join("-") }
    : { id: "claude", name: "Claude", api: "https://api.anthropic.com/", model: /claude-/i, requestId: "request-id", answerId: /"id":\s*"(msg_[^"]+)"/, made: ["sk", "ant", "api03", "simulated"].join("-"), revoked: ["sk", "ant", "api03", "revoked", "for", "testing"].join("-") };
const API = AI.api;
const LIVE = ENGINE === "claude" || ENGINE === "openai";
const STORED = LIVE ? testKey(AI.id) : null;
const KEY = STORED ? STORED.key : AI.made;
const usesClaude = ENGINE !== "offline";
const WAIT = LIVE ? 9 * 60_000 : 90_000;

if (!["claude", "openai", "offline", "simulated"].includes(ENGINE)) throw new Error(`Unknown engine "${ENGINE}".`);
if (!SITE && !existsSync("out/build.json")) throw new Error("Build the site first: bash scripts/build-pages.sh");
mkdirSync(OUT, { recursive: true });

const report = {
  engine: ENGINE,
  ai: usesClaude ? AI.name : undefined,
  live: LIVE,
  startedAt: new Date().toISOString(),
  commit: process.env.GITHUB_SHA ?? execFileSync("git", ["rev-parse", "HEAD"]).toString().trim(),
  build: SITE ? (await (await fetch(`${SITE}build.json?t=${Date.now()}`)).json()).build : JSON.parse(readFileSync("out/build.json", "utf8")).build,
  site: SITE || undefined,
  only: ONLY.length ? ONLY : undefined,
  browsers: {},
  scenarios: [],
  problems: [],
};

if (STORED && !KEY) {
  report.blocked = STORED.why;
  writeReport(report, OUT);
  console.error(`BLOCKED: ${report.blocked}`);
  process.exit(2);
}

const clean = (s) => String(s).replace(/sk-[\w*-]{6,}/g, "[key]");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (s) => console.log(`${new Date().toISOString().slice(11, 19)}  ${clean(s)}`);

// ─────────────────────────── Browser ───────────────────────────

// The released app comes with an encrypted private file. Here it holds a made-up memory with a made-up passcode.
const PACK = join(OUT, "sample-pack.json");
writeFileSync(PACK, JSON.stringify(await samplePack()));
const server = SITE ? null : spawn("node", ["scripts/serve-pages.cjs", String(PORT)], { stdio: "ignore", env: { ...process.env, PRIVATE_PACK: PACK } });
const browsers = {};
async function browserFor(device) {
  // An iPhone uses Safari's engine, so phone tests use WebKit wherever it is installed.
  const phone = device === "phone";
  const safari = process.env.WEBKIT || webkit.executablePath(), hasWebkit = existsSync(safari);
  const name = phone && hasWebkit ? "webkit" : "chromium";
  browsers[name] ??= await (name === "webkit" ? webkit.launch({ executablePath: safari }) : chromium.launch());
  report.browsers[device] = `${name === "webkit" ? "WebKit" : "Chromium"} ${browsers[name].version()}${phone ? " as an iPhone 14 (emulated, not a physical phone)" : " at 1440 by 900"}`;
  return browsers[name];
}

/** Opens the app in a fresh profile and records every call it makes to the AI. */
async function open(device) {
  const browser = await browserFor(device);
  // In Safari's engine a page's service worker would send prepared requests to the real service.
  const ctx = await browser.newContext({ ...(device === "phone" ? devices["iPhone 14"] : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), acceptDownloads: true, ...(ENGINE === "simulated" ? { serviceWorkers: "block" } : {}) });
  const page = await ctx.newPage();
  await ctx.addInitScript(() => {
    // The lookup of an address runs in a frame that may touch nothing, and neither may this.
    if (self.origin === "null") return;
    sessionStorage.setItem("ops-intro-seen", "1");
    // Safari's engine won't let a test read the clipboard, so keep a note of what the app put there.
    const write = navigator.clipboard?.writeText?.bind(navigator.clipboard);
    if (write) navigator.clipboard.writeText = (t) => ((window.__copied = t), write(t).catch(() => {}));
  });
  // `expected` is on only while a failure is being caused on purpose.
  const s = { ctx, page, desk: device === "desktop", calls: [], pings: [], errors: [], preloads: new Set(), outside: new Set(), pending: [], expected: false };
  // Safari's engine reports a page preload that was cut off by moving to another page as an access error.
  // Those files are requested again at the end: only one that really can't be opened is an error.
  const problem = (text, from = "") => {
    // Public services the map asks are slow at times, and a gateway's error page carries no permission for a browser.
    // They are asked again at the end too: only one that really can't be used is an error.
    const asked = text.match(/^Access to fetch at '(https:\/\/[^']+)'/)?.[1] ?? (/^Failed to load resource/.test(text) && /^https:/.test(from) ? from : "");
    if (asked && ![BASE, API].some((own) => asked.startsWith(new URL(own).origin))) return void s.outside.add(asked);
    // The same goes for the short question whether Claude can be reached. The next page asks it again.
    if (/\/v1\/models\/\S* due to access control checks/.test(text)) return;
    // The test browser's own switch for service workers fails in that closed frame.
    if (/'serviceWorker'[^]*sandboxed/.test(text)) return;
    const cut = text.match(/\/([\w.-]+(?::\d+)?\/Aa\/\S*) due to access control checks/)?.[1];
    if (cut) s.preloads.add(`${/^localhost:/.test(cut) ? "http" : "https"}://${cut}`);
    else s.errors.push(clean(text).slice(0, 300));
  };
  page.on("dialog", (d) => void d.accept());
  page.on("pageerror", (e) => problem(e.message));
  page.on("console", (m) => m.type() === "error" && !s.expected && !/status of 401/.test(m.text()) && !(s.refusing && /access.control/i.test(m.text())) && problem(m.text(), m.location().url));
  page.on("response", (r) => {
    if (!r.url().startsWith(API) || r.request().method() === "OPTIONS") return;
    // The app also asks, for free, whether its key still works. That is not a reply from Claude.
    if (r.request().method() === "GET") s.pings.push({ status: r.status(), path: new URL(r.url()).pathname });
    else s.pending.push(recordCall(s, r));
  });
  page.on("requestfailed", (r) => r.url().startsWith(API) && r.method() === "POST" && s.calls.push({ at: new Date().toISOString(), status: 0, error: r.failure()?.errorText ?? "failed" }));
  if (ENGINE === "simulated") await (await import("./simulate.ts")).simulate(page, API);
  return s;
}

/** The AI's own words, from a reply that arrives whole or in pieces. */
function answerIn(body) {
  try {
    if (!/^\s*\{/.test(body)) return body.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6))).map((e) => (e.type === "response.output_text.delta" ? e.delta : (e.delta?.text ?? ""))).join("");
    const whole = JSON.parse(body);
    return (whole.content ?? whole.output.flatMap((o) => o.content ?? [])).map((c) => c.text ?? "").join("");
  } catch {
    return "";
  }
}

/** Evidence that a real reply came back: who answered, its request ID, model and token counts. */
async function recordCall(s, r) {
  const call = { at: new Date().toISOString(), path: new URL(r.url()).pathname, status: r.status(), requestId: r.headers()[AI.requestId] ?? null };
  s.calls.push(call);
  try {
    const sent = JSON.parse(r.request().postData() ?? "{}");
    call.model = sent.model;
    // Only the words of the request, to check that nothing private is in them.
    const asked = sent.messages ?? (typeof sent.input === "string" ? [{ content: sent.input }] : (sent.input ?? []).filter((m) => m.role === "user"));
    const parts = asked.flatMap((m) => (typeof m.content === "string" ? [m.content] : m.content.filter((b) => /^(input_)?text$/.test(b.type)).map((b) => b.text)));
    Object.defineProperty(call, "sent", { value: parts.join("\n"), enumerable: false });
    // All of it, rules and settings included, to prove what is not in it.
    Object.defineProperty(call, "raw", { value: r.request().postData() ?? "", enumerable: false });
    const has = Object.keys((sent.output_config ?? sent.text)?.format?.schema?.properties ?? {});
    call.task = Object.entries({ pictures: "looks at pictures", samePrice: "reads a customer's message", replies: "writes replies", prices: "reads the request", blocks: "writes", orientation: "designs the pages", sentences: "learns a style", serviceScope: "reads a document", map: "draws a map", pins: "adds devices to a map", opportunities: "sorts leads", identityRefs: "sorts a site brief" }).find(([k]) => has.includes(k))?.[1] ?? "other";
    call.memory = JSON.stringify(sent.system ?? [sent.instructions, (sent.input ?? []).filter?.((m) => m.role === "developer")]).includes(JSON.stringify(SAMPLE_MEMORY).slice(1, -1));
  } catch { /* not JSON */ }
  try {
    const tls = await r.securityDetails();
    if (tls) call.certificate = `${tls.subjectName ?? ""} issued by ${tls.issuer ?? ""}`.trim();
  } catch { /* not offered by this browser */ }
  try {
    const body = await r.text();
    Object.defineProperty(call, "body", { value: body, enumerable: false });
    const num = (k) => Math.max(0, ...[...body.matchAll(new RegExp(`"${k}":\\s*(\\d+)`, "g"))].map((m) => Number(m[1])));
    call.model = body.match(/"model":\s*"([^"]+)"/)?.[1] ?? call.model;
    call.messageId = body.match(AI.answerId)?.[1] ?? null;
    call.stop = [...body.matchAll(/"stop_reason":\s*"([^"]+)"/g)].at(-1)?.[1] ?? body.match(/"type":\s*"response\.(completed|incomplete|failed)"/)?.[1] ?? null;
    call.inputTokens = num("input_tokens") + num("cache_read_input_tokens") + num("cache_creation_input_tokens");
    call.outputTokens = num("output_tokens");
    call.cachedTokens = Math.max(num("cache_read_input_tokens"), num("cached_tokens"));
    call.writtenTokens = num("cache_creation_input_tokens");
    // Claude counts its searches. OpenAI lists each one in its finished answer.
    call.searches = num("web_search_requests") || (body.split('"type":"response.completed"').at(-1).match(/"action":\s*\{[^{}]*?"type":\s*"search"/g) ?? []).length;
    // Fictional test customers only. Kept next to the report, to compare what Claude wrote with what was printed.
    Object.defineProperty(call, "answer", { value: clean(answerIn(body)), enumerable: false });
    if (call.status >= 400) call.error = clean(body.match(/"message":\s*"([^"]+)"/)?.[1] ?? "").slice(0, 200);
  } catch { /* some browsers drop a streamed body once the page has read it */ }
}

const settled = (page) => page.waitForFunction(() => !document.querySelector(".intro") && document.readyState === "complete", null, { timeout: 40_000 });
async function go(s, path) {
  const open = () => s.page.goto(BASE + path, { waitUntil: "load" });
  await open().catch(async (e) => {
    // The test browser itself gave up before the page came. That says nothing about the app, so it is tried once more.
    if (!/WebKit encountered an internal error/.test(e.message)) throw e;
    await sleep(1500);
    s.errors = s.errors.filter((x) => !/WebKit encountered an internal error/.test(x));
    await open();
  });
  await sleep(300);
  await settled(s.page);
  // Nobody types a request before the page has read the saved key. The dot in the chat shows that it has.
  if (path.startsWith("compose")) await s.page.waitForFunction(() => document.querySelector(".build-ping, .text-warn"), null, { timeout: 5000 }).catch(() => {});
}
const table = (page, name) =>
  page.evaluate(
    (store) =>
      new Promise((ok, no) => {
        const r = indexedDB.open("orkin-proposal-studio");
        r.onerror = () => no(r.error);
        r.onsuccess = () => {
          const q = r.result.transaction(store).objectStore(store).getAll();
          q.onsuccess = () => (r.result.close(), ok(q.result));
          q.onerror = () => no(q.error);
        };
      }),
    name,
  );
/** Changes one saved setting directly, to recreate a key that was revoked after it was saved. */
const setKey = (page, key) =>
  page.evaluate(
    ([k, openai]) =>
      new Promise((ok, no) => {
        const r = indexedDB.open("orkin-proposal-studio");
        r.onsuccess = () => {
          const t = r.result.transaction("settings", "readwrite"), st = t.objectStore("settings"), g = st.get("settings");
          g.onsuccess = () => (openai ? (g.result.ai.openai.key = k) : (g.result.ai.apiKey = k), st.put(g.result));
          t.oncomplete = () => (r.result.close(), ok());
          t.onerror = () => no(t.error);
        };
      }),
    [key, AI.id === "openai"],
  );
const jobOf = async (page) => {
  const id = new URL(page.url()).searchParams.get("id");
  return id ? (await table(page, "proposals")).find((p) => p.id === id) ?? null : null;
};
const shot = (s, name, full = true) => s.page.screenshot({ path: join(OUT, `${name}.png`), fullPage: full }).catch((e) => s.errors.push(`screenshot ${name}: ${e.message.slice(0, 80)}`));

// ─────────────────────────── Steps ───────────────────────────

/** A sample rep, so no real person's details end up in a test document. Typed at full speed, as a password manager would. */
async function setup(s) {
  await go(s, "settings");
  const { page } = s;
  const fields = { Name: ["name", REP.name], "Professional title": ["title", REP.title], Phone: ["phone", REP.phone], "Email (shown on proposals)": ["email", REP.email] };
  await page.getByLabel("Name", { exact: true }).waitFor({ timeout: 30_000 });
  for (const [label, [, value]] of Object.entries(fields)) await page.getByLabel(label, { exact: true }).fill(value);
  let saved = {};
  for (const until = Date.now() + 10_000; Date.now() < until; await sleep(250)) {
    saved = (await table(page, "settings"))[0]?.profile ?? {};
    if (Object.values(fields).every(([k, v]) => saved[k] === v)) return;
  }
  // Say what the page showed, so a failure here can be explained.
  const seen = await page.evaluate(() => ({ fields: [...document.querySelectorAll("input")].slice(0, 5).map((i) => i.value), main: getComputedStyle(document.querySelector("main") ?? document.body).opacity, running: document.getAnimations().filter((a) => a.playState !== "finished").map((a) => a.animationName ?? a.id).slice(0, 8) })).catch(() => null);
  throw new Error(`The sample rep was not saved, so the run stopped before making any document. Not saved: ${Object.entries(fields).filter(([, [k, v]]) => saved[k] !== v).map(([l]) => l).join(", ")}. On screen: ${JSON.stringify(seen)}`);
}

/** The home screen has the choice of AI. After one tap the screen asks for that one's own key. */
async function pick(s, name) {
  const { page } = s;
  await go(s, "");
  await page.getByRole("group", { name: "Which AI writes" }).getByRole("tab", { name: AI.name }).click();
  const want = new RegExp(`^connect ${AI.name}$`, "i"), line = page.getByTestId("claude-status").first();
  for (const until = Date.now() + 10_000; Date.now() < until && !want.test(await line.innerText().catch(() => "")); ) await sleep(200);
  const says = (await line.innerText().catch(() => "")).trim();
  await shot(s, `${name}-picked`, false);
  await go(s, "settings");
  return pass("picked", `${AI.name} is picked on the home screen, and the app asks for its key`, want.test(says), says);
}

async function connect(s, name) {
  const { page } = s;
  const field = page.getByLabel(`${AI.name} API key`);
  await field.scrollIntoViewIfNeeded();
  await field.fill(KEY);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  const done = page.getByText(/^Verified with /), refused = page.locator("div.text-red").filter({ hasText: /\w{3}/ });
  for (const until = Date.now() + 90_000; Date.now() < until && !(await done.isVisible()) && !(await refused.count()); ) await sleep(300);
  const ok = await done.isVisible();
  const text = ok ? await done.innerText() : (await refused.first().innerText().catch(() => "")) || "No answer to the key test.";
  await shot(s, `${name}-connected`, false);
  return { id: "connect", label: "The key test in Settings passes", status: ok ? "pass" : "fail", detail: text };
}

/** The start card asks for the passcode of the master memory. A rep who has none can go on without it. */
async function masterMemory(s, key, load) {
  const { page } = s, out = [], card = page.locator(".card", { hasText: "Load your master memory" }).first(), line = page.getByTestId("memory-status").first();
  await card.waitFor({ timeout: 20_000 });
  if (!load) {
    await card.getByRole("button", { name: "I’ll do it later" }).click();
    await card.waitFor({ state: "hidden", timeout: 10_000 });
    return [pass("memory_later", "Going on without a master memory is possible, and the screen says so", /no memory/i.test(await line.innerText()), await line.innerText())];
  }
  await shot(s, `${key}-memory`, false);
  const field = card.getByLabel("Private data passcode"), unlock = card.getByRole("button", { name: "Unlock" });
  await field.fill("WRON-GPAS-SCOD-E000");
  await unlock.click();
  const refused = await card.getByRole("alert").innerText({ timeout: 30_000 }).catch(() => "");
  out.push(pass("memory_wrong", "A wrong passcode is refused in plain words", /passcode/i.test(refused), refused));
  await field.fill(PASSCODE);
  await unlock.click();
  await page.waitForFunction(() => /memory loaded/i.test(document.querySelector('[data-testid="memory-status"]')?.textContent ?? ""), null, { timeout: 60_000 }).catch(() => {});
  out.push(pass("memory_loaded", "The passcode loads the master memory, and the home screen says so", /memory loaded/i.test(await line.innerText().catch(() => "")), await line.innerText().catch(() => "nothing shown")));
  return out;
}

/** The check a rep can run with one tap in Settings: a made-up job through Claude, the PDF and the Negotiation Assistant. */
async function trialRun(s, name, memory) {
  const { page } = s, out = [], before = (await table(page, "proposals")).length;
  await go(s, "settings#ai");
  const start = page.getByRole("button", { name: /^(?:Run the check|Check again)$/ });
  // It waits behind a line of its own, so that Settings stays short.
  if (!(await start.isVisible().catch(() => false))) await page.getByRole("button", { name: /^Check that everything works/ }).click();
  await start.click();
  const end = page.getByText(/^(?:Everything works|Something needs a look)/).first();
  await page.getByRole("button", { name: "Check again" }).waitFor({ timeout: WAIT * 2 });
  await end.waitFor({ timeout: 5000 }).catch(() => {});
  const lines = [s.desk ? await page.getByTestId("check-about").innerText() : "", await page.getByTestId("check-lines").innerText()].join(" ").replace(/\s+/g, " ");
  await page.getByTestId("check-lines").scrollIntoViewIfNeeded().catch(() => {});
  await shot(s, `${name}-check`, false);
  out.push(pass("trial", "The one-tap check passes: write, change, PDF and a customer's request", await page.getByText(/^Everything works/).isVisible().catch(() => false), lines));
  out.push(pass("trial_memory", "It says which memory was used", (memory ? /written with your master memory/i : /isn’t loaded/i).test(lines), lines));
  out.push(pass("trial_clean", "Its sample proposal is gone afterwards", (await table(page, "proposals")).length === before));
  await go(s, `compose?id=${s.job}`);
  return out;
}

/** A past proposal becomes a style reference: Claude says how it is written, the rep approves it, and none of its facts are in the notes. */
async function styleRun(s, name, x) {
  const { page } = s, out = [];
  await go(s, "knowledge?tab=documents");
  await page.locator('input[type="file"]').first().setInputFiles(join("scripts/live/papers", x.file));
  await page.getByRole("button", { name: `Use its style: ${x.file}` }).click({ timeout: 30_000 });
  const sheet = page.getByRole("dialog", { name: "Style reference" });
  await sheet.getByLabel("The order").waitFor({ timeout: WAIT });
  const fields = await sheet.locator("input, textarea").evaluateAll((e) => e.map((f) => f.value));
  const [order, sentences] = [await sheet.getByLabel("The order").inputValue(), await sheet.getByLabel("Sentences you come back to").inputValue()];
  await shot(s, `${name}-notes`, false);
  out.push(pass("style_notes", `${AI.name} describes the order, the pace and the sentences`, order.split("\n").length >= 3 && /\[[^\]]+\]/.test(sentences), fields.join(" / ")));
  out.push(pass("style_private", "No name, place, count, price or promise of that customer is in the notes", !x.never.test(fields.join("\n")) && !/\d|\$/.test(fields.join("\n")), fields.join(" / ").match(x.never)?.[0] ?? ""));
  await sheet.getByRole("button", { name: "Use this style" }).click();
  await sheet.waitFor({ state: "hidden" });
  out.push(pass("style_on", "The past proposal shows that its style is in use", await page.getByRole("button", { name: `Style in use: ${x.file}` }).isVisible().catch(() => false)));
  await go(s, "compose");
  return out;
}

/** A finished proposal is read by Claude, the rep ticks what is right, and it becomes a draft. */
async function importRun(s, name, x) {
  const { page } = s, out = [];
  await go(s, "import");
  await page.locator('input[type="file"]').first().setInputFiles(join("scripts/live/papers", x.file));
  await page.getByRole("button", { name: `Have ${AI.name} read it` }).click({ timeout: 30_000 });
  await page.getByText(`${AI.name} has read this document.`).waitFor({ timeout: WAIT });
  const read = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  await shot(s, `${name}-read`);
  for (const [what, r] of Object.entries(x.finds)) out.push(pass("import_found", `${AI.name} found the ${what}`, r.test(read), read));
  const ticked = () => page.locator('[role="checkbox"][aria-checked="true"]').count();
  out.push(pass("import_ticks", "Nothing is used before the rep has ticked it", (await ticked()) === 0, `${await ticked()} ticked`));
  await page.getByRole("button", { name: "Tick all" }).click();
  await page.getByRole("button", { name: "Give it a new design" }).click();
  await page.waitForURL(/proposal\?id=/, { timeout: 30_000 });
  const p = await jobOf(page), pr = p?.programs?.[0];
  const got = { customer: p?.customer.name, devices: p?.programs.flatMap((g) => g.equipment.map((e) => e.quantity)), prices: p?.programs.map((g) => g.pricing?.recurringOverride?.cents ?? null), schedule: pr?.frequency.kind };
  const want = x.makes;
  out.push(pass("import_draft", "The new draft has the document's customer, stations, price and schedule", got.customer === want.customer && got.devices.includes(want.devices) && got.prices.includes(want.price) && got.schedule === want.schedule, JSON.stringify(got)));
  return out;
}

/** What the app says about its connection, on the home screen. */
async function status(s, want) {
  await go(s, "");
  const line = s.page.getByTestId("claude-status").first();
  for (const until = Date.now() + 25_000; Date.now() < until && !want.test(await line.innerText().catch(() => "")); ) await sleep(300);
  return (await line.innerText().catch(() => "")).trim();
}

/**
 * Without a connection the app must refuse to write. Only then, and only because it is asked to for
 * this one request, does the offline engine write a draft. Later turns switch Require Claude off by hand.
 */
async function refusesWithoutClaude(s, say) {
  const { page } = s, out = [];
  out.push(pass("says_connect", "The home screen says to connect Claude", /connect claude/i.test(await status(s, /connect claude/i))));
  await go(s, "compose");
  await page.getByLabel("Message the proposal engine").fill(say);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await faultCard(page).waitFor({ timeout: 30_000 });
  await sleep(1500);
  out.push(pass("refuses", "Without Claude nothing is written", !(await jobOf(page)) && !(await table(page, "proposals")).some((p) => p.chat?.length), clean(await faultCard(page).innerText()).replace(/\s+/g, " ")));
  await shot(s, "N1-not-connected", false);
  await faultCard(page).getByRole("button", { name: "Dismiss this request" }).click();
  await page.getByRole("button", { name: /^Engine: / }).click();
  await page.locator("#require-claude").click();
  await page.keyboard.press("Escape");
  await sleep(400);
  return out;
}

/** The card for a request that didn't finish. */
const faultCard = (page) => page.locator(".card").filter({ has: page.getByRole("button", { name: "Dismiss this request" }) }).last();

/** Waits for the reply to be saved, or for the app to say it failed. */
async function reply(page, before) {
  const until = Date.now() + WAIT;
  while (Date.now() < until) {
    const p = await jobOf(page);
    const turns = p?.chat?.filter((t) => t.role === "assistant").length ?? 0;
    if (turns > before) return { job: p };
    const fault = faultCard(page);
    if (await fault.isVisible().catch(() => false)) return { fault: clean(await fault.innerText()) };
    await sleep(700);
  }
  return { fault: `No answer after ${Math.round(WAIT / 1000)} seconds.` };
}

/**
 * Nobody said what the first service costs, so the app asks, with the amounts on the buttons. The amounts are
 * checked against the regular price before the rep taps one. Without a wish of its own a conversation has none.
 */
async function answerFirst(s, turn) {
  const { page } = s, out = [], q = page.getByRole("region", { name: "What I understood" }).getByRole("group", { name: "Question" });
  const read = async () => ((await q.isVisible().catch(() => false)) ? (await q.innerText()).replace(/\s+/g, " ").trim() : "");
  const asks = /^(?:Initial service|Is there an initial charge)/;
  const shown = (n) => `$${(n / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  await sleep(600);
  for (let i = 0; i < 5; i++) {
    const text = await read();
    if (!asks.test(text)) break;
    const per = factsOf(await jobOf(page)).programs.map((x) => x.price).filter(Boolean);
    if (/^Initial service/.test(text)) out.push(pass(`first_asked${i || ""}`, "The app asks about the initial service, with the right amounts", per.some((c) => [2, 3, 4].every((n) => text.includes(shown(n * c)))), text));
    await q.getByRole("button", { name: turn.first ?? /^No initial charge/ }).first().click();
    for (const end = Date.now() + 20_000; Date.now() < end; await sleep(300)) if ((await read()) !== text) break;
    await sleep(700);
  }
  if (turn.first) out.push(pass("first_tapped", "One tap decides it", out.length > 0 && !asks.test(await read()), await read()));
  return out;
}

/** Turns the pages of a downloaded PDF into pictures, so a person can look at them. */
function picture(file, name) {
  try { execFileSync("pdftoppm", ["-r", "110", "-png", file, join(OUT, name)]); } catch { report.problems.push("pdftoppm is not installed, so the PDF pages were not turned into pictures."); }
}

/** The one place that says whether the PDF can go out. On a wide desktop window it is the same as in the review. */
const verdict = (s) => (s.desk ? s.page.getByRole("region", { name: "Quality review" }) : s.page.locator(".card", { hasText: "Matches your instructions" })).first();

/**
 * A section the rep locked keeps its wording when the deal changes. The app has to stop the PDF and
 * say why; the rep then settles it with one tap. Returns what happened as checks.
 */
async function settleLocked(s) {
  const { page } = s, out = [];
  const card = verdict(s);
  const read = async () => {
    // The verdict comes once the new PDF has been read.
    for (const end = Date.now() + 60_000; Date.now() < end; await sleep(500)) if (!/Checking the finished PDF/.test(await card.innerText().catch(() => ""))) break;
    return (await card.innerText().catch(() => "")).replace(/\s+/g, " ");
  };
  for (let i = 0; i < 4; i++) {
    const text = await read();
    if (!/You locked this section/.test(text)) break;
    if (!i) out.push(pass("locked_clash", "A locked section that contradicts the new terms stops the PDF and says why", (s.desk ? /to fix before this can go out/ : /to settle before this goes out/).test(text), text));
    await card.getByRole("button", { name: s.desk ? "Fix" : "Correct wording", exact: true }).first().click();
    await sleep(2500);
    await settled(page);
  }
  if (out.length) out.push(pass("locked_settled", `“${s.desk ? "Fix" : "Correct wording"}” settles it`, !/You locked this section/.test(await read())));
  return out;
}

/** Downloads the PDF exactly as a rep would, then reads it back. */
async function getPdf(s, name) {
  const { page } = s;
  const button = page.getByRole("button", { name: "Download PDF" });
  const until = Date.now() + 90_000;
  while (Date.now() < until) {
    if (await button.isEnabled().catch(() => false)) break;
    if (await page.getByText(s.desk ? /to fix before this can go out/ : "but it can’t be sent until").first().isVisible().catch(() => false)) {
      await sleep(1500);
      if (await button.isEnabled().catch(() => false)) break;
      return { blocked: (await page.getByRole("region", { name: "Document" }).innerText()).replace(/\s+/g, " ").slice(0, 700) };
    }
    await sleep(400);
  }
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), button.click()]);
  const file = join(OUT, `${name}.pdf`);
  await d.saveAs(file);
  const pdf = await readPdf(file);
  picture(file, name);
  return { file: `${name}.pdf`, suggested: d.suggestedFilename(), ...pdf };
}

const pass = (id, label, ok, detail = "") => ({ id, label, status: ok ? "pass" : "fail", detail: clean(detail).slice(0, 400) });
/** What the steps in the other files need from here. */
const kit = { pass, jobOf, table, shot, go, settled, settleLocked, reply, picture, OUT, WAIT, usesClaude, live: LIVE, ai: AI.name, model: AI.model };

async function doTurn(s, sc, turn, memo) {
  const { page } = s;
  const name = turn.id;
  const r = { id: turn.id, name: turn.name, say: turn.say ?? null, checks: [], calls: [] };
  const from = s.calls.length, started = Date.now();
  const expect = { ...EXPECT[turn.expect], ...(turn.with ?? {}) };
  const before = memo.job;
  try {
    if (turn.say) {
      const count = before?.chat?.filter((t) => t.role === "assistant").length ?? 0;
      if (turn.attach) {
        await page.locator('input[type="file"][multiple]').first().setInputFiles(turn.attach.map((f) => join("scripts/live/pictures", f)));
        for (const f of turn.attach) await page.getByText(f.split("/").pop()).first().waitFor({ timeout: 20_000 });
      }
      await page.getByLabel("Message the proposal engine").fill(turn.say);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      const got = await reply(page, count);
      r.seconds = Math.round((Date.now() - started) / 1000);
      if (got.fault) {
        r.checks.push(pass("reply", "The request was answered", false, got.fault));
        await shot(s, `${name}-chat`);
        return r;
      }
      memo.job = got.job;
      const last = got.job.chat.filter((t) => t.role === "assistant").at(-1);
      r.reply = last.text;
      const shown = page.getByTestId("provider").last();
      await shown.waitFor({ timeout: 15_000 }).catch(() => {});
      r.shownAs = await shown.innerText().catch(() => "");
      const heading = await page.locator(".card", { has: shown }).last().locator(".hud-eyebrow").first().innerText().catch(() => "");
      r.checks.push(pass("reply", "The request was answered", true, `${r.seconds} s`));
      if (usesClaude) r.checks.push(pass("provider", `Written by ${AI.name}, and labeled with the model that answered`, last.mode === "ai" && AI.model.test(r.shownAs) && [heading, r.shownAs].every((x) => new RegExp(AI.name, "i").test(x)), `${last.mode} · ${heading} · ${r.shownAs}`.replace(/\s+/g, " ")));
      else r.checks.push(pass("provider", "Labeled as the offline engine", last.mode === "offline" && /offline engine/i.test(r.shownAs), `${last.mode} · ${r.shownAs}`));
      if (turn.changesText && !usesClaude) r.checks.push(pass("honest", "Says that rewording needs Claude", /needs claude/i.test(last.text), last.text));
      if (turn.asks) {
        // The reply, its questions and the card with what was understood: wherever the rep would see it.
        const seen = [last.text, ...(last.questions ?? []), ...(last.assumptions ?? []), await page.getByRole("region", { name: "What I understood" }).innerText().catch(() => "")].join(" ").replace(/\s+/g, " ");
        r.checks.push(pass("asks", `The rep is told about it: ${turn.asks.source}`, turn.asks.test(seen), seen));
      }
      if (!turn.held && usesClaude) {
        r.checks.push(...(await answerFirst(s, turn)));
        memo.job = await jobOf(page);
      }
      if (turn.customerAsk) {
        const offered = await page.getByRole("button", { name: "Compare the options" }).waitFor({ timeout: 10_000 }).then(() => true, () => false);
        r.checks.push(pass("ask", "The customer's request is offered as a decision, not applied", !!last.ask && offered, last.ask ?? "no comparison offered"));
      }
    } else if (turn.undo) {
      await page.getByRole("button", { name: /undo this change/i }).last().click();
      await page.waitForFunction((n) => document.body.innerText.includes(n), "Undone", { timeout: 20_000 });
      await sleep(800);
      memo.job = await jobOf(page);
      r.checks.push(pass("undo", "Undo brings back the earlier price and terms", !changedFacts(memo.beforeEdit, factsOf(memo.job)).length, changedFacts(memo.beforeEdit, factsOf(memo.job)).join("; ")));
      if (turn.undoesText) r.checks.push(pass("undo_text", "Undo brings back the earlier wording, word for word", !changedPieces(memo.beforeJob, memo.job).ids.length, `${changedPieces(memo.beforeJob, memo.job).ids.length} pieces differ`));
    } else if (turn.tap) {
      const card = page.getByRole("region", { name: "What I understood" }), choice = card.getByRole("button", { name: turn.tap });
      await choice.click();
      await choice.waitFor({ state: "hidden", timeout: 30_000 });
      await sleep(1200);
      memo.job = await jobOf(page);
      r.checks.push(pass("tap", "One tap settles the question", !(await card.getByRole("group", { name: "Question" }).isVisible().catch(() => false)), memo.job.chat.at(-1).text));
    } else if (turn.compare) {
      await page.getByRole("button", { name: "Compare changes" }).last().click();
      const sheet = page.getByRole("dialog", { name: "Compare changes" });
      await sheet.waitFor({ timeout: 15_000 });
      await sleep(600);
      const text = (await sheet.innerText()).replace(/\s+/g, " ");
      await shot(s, `${name}-compare`, false);
      r.checks.push(pass("compare", "The change can be compared, and no price or term is in it", text.length > 80 && !/\$\d+[^$]{0,30}→/.test(text), text));
      await sheet.getByRole("button", { name: "Close" }).first().click();
      await sheet.waitFor({ state: "hidden" });
    } else if (turn.intel) {
      r.checks.push(...(await INTEL[turn.intel](s, name, turn, kit)));
    } else if (turn.style) {
      r.checks.push(...(await styleRun(s, name, turn.style)));
    } else if (turn.import) {
      r.checks.push(...(await importRun(s, name, turn.import)));
    } else if (turn.trial) {
      s.job = memo.job.id;
      r.checks.push(...(await trialRun(s, name, !!sc.memory)));
    } else if (turn.reopen) {
      await go(s, "library");
      // By its own address: rough notes don't always name a customer.
      await page.locator(`a[href*="id=${memo.job.id}"]`).first().click();
      await page.getByRole("link", { name: /proposal engine chat/i }).click();
      await page.getByLabel("Message the proposal engine").waitFor({ timeout: 30_000 });
      memo.job = await jobOf(page);
      r.checks.push(pass("reopen", "The saved job is unchanged after reopening", !changedFacts(factsOf(before), factsOf(memo.job)).length, changedFacts(factsOf(before), factsOf(memo.job)).join("; ")));
      r.checks.push(pass("history", "The conversation is still there", memo.job.chat.length === before.chat.length, `${memo.job.chat.length} of ${before.chat.length} messages`));
    } else if (turn.section) {
      r.checks.push(...(await sectionTools(s, name, before)));
      memo.job = await jobOf(page);
    } else if (turn.offlineRetry) {
      r.checks.push(...(await offlineRetry(s, name, before)));
      memo.job = await jobOf(page);
    } else if (turn.desk) {
      r.checks.push(...(await (DESK[turn.desk] ?? ACCOUNTS[turn.desk])(s, name, memo, turn, kit)));
      if (!memo.job) return r;
      // Not every one of these screens has the proposal in its address.
      memo.job = (await table(page, "proposals")).find((p) => p.id === memo.job.id);
    } else if (turn.map) {
      r.checks.push(...(await MAPS[turn.map](s, name, memo, turn, kit)));
      if (!memo.job) return r;
      memo.job = (await table(page, "proposals")).find((p) => p.id === memo.job.id);
    } else if (turn.field) {
      r.checks.push(...(await FIELD[turn.field](s, name, memo, turn, kit)));
      if (!memo.job) return r;
      memo.job = (await table(page, "proposals")).find((p) => p.id === memo.job.id);
    } else if (turn.stellar) {
      r.checks.push(...(await STELLAR[turn.stellar](s, name, memo, turn, kit)));
    } else if (turn.deal) {
      r.checks.push(...(await DEAL[turn.deal](s, name, memo, turn, kit)));
      memo.job = await jobOf(page);
    }
    if (turn.document === false) return r;
    r.checks.push(...checkJob(memo.job, expect));
    if (turn.keepsFacts) {
      const allowed = Array.isArray(turn.keepsFacts) ? turn.keepsFacts : [];
      const moved = changedFacts(factsOf(before), factsOf(memo.job)).filter((c) => !allowed.some((a) => c.split(":")[0].endsWith(a)));
      r.checks.push(pass("kept", allowed.length ? `Only the ${allowed.join(" and ")} changed` : "Every price, count, schedule and term stayed the same", !moved.length, moved.join("; ")));
    }
    if (turn.builtLike) {
      const mine = s.calls.slice(from).filter((c) => c.sent);
      const wrote = mine.find((c) => c.task === "writes");
      r.checks.push(pass("style_used", `${AI.name} wrote with the approved style, and the app says so`, !!wrote && /HOW THE REP LIKES THIS KIND OF PROPOSAL/.test(wrote.sent) && (await page.getByText(`Built like your style reference “${turn.builtLike}”`).count()) > 0));
      r.checks.push(pass("style_sent_clean", "Nothing from that past proposal was sent along", !mine.some((c) => turn.never.test(c.sent)), mine.map((c) => c.sent.match(turn.never)?.[0]).filter(Boolean).join(", ")));
    }
    if (turn.sameStory) r.checks.push(pass("same_story", `Only the presentation changed: every word ${AI.name} wrote is the same`, !changedPieces(before, memo.job).ids.length, `${changedPieces(before, memo.job).ids.length} pieces of text changed`));
    if (turn.pageTwo) {
      const moved = changedPieces(before, memo.job, memo.pageOne ?? "");
      r.checks.push(pass("page_two", "Something on page two changed and page one is word for word the same", moved.ids.length > 0 && memo.pageOne != null && !moved.first.length, memo.pageOne == null ? "The step before had no PDF, so its page one is unknown." : `${moved.ids.length} pieces changed, ${moved.first.length} of them on page one`));
    }
    if (expect.strip) {
      const strip = (await page.getByTestId("understood-strip").first().innerText().catch(() => "")).trim();
      r.checks.push(pass("strip", "“What I understood” is right", strip.includes(inUnits(expect.strip)), strip));
    }
    r.checks.push(...(await settleLocked(s)));
    memo.job = await jobOf(page);
    const pdf = await getPdf(s, name);
    if (turn.held) {
      const seen = `${memo.job.chat.at(-1).text} ${await page.getByRole("region", { name: "What I understood" }).innerText().catch(() => "")}`.replace(/\s+/g, " ");
      await shot(s, `${name}-chat`);
      r.checks.push(pass("held", "The app asks, and holds the PDF until it is answered", !!pdf.blocked && turn.held.test(seen), pdf.blocked ? seen : "The PDF could be downloaded."));
      return r;
    }
    const says = (await verdict(s).innerText().catch(() => "")).replace(/\s+/g, " ");
    if (!pdf.blocked) r.checks.push(pass("match", "The app's own check against the instructions passes", (s.desk ? /^Ready to send/ : /instructions? (?:are|is) in the document|worth a look/i).test(says), says));
    await shot(s, `${name}-chat`);
    if (pdf.blocked) {
      r.checks.push(pass("pdf", "The customer PDF can be downloaded", false, pdf.blocked));
      memo.pageOne = null; // the next step has no page to compare with
    } else {
      r.pdf = pdf.file;
      r.checks.push(pass("pdf", "The customer PDF can be downloaded", true, pdf.suggested));
      // The engine on the device composes its text while drawing; there is no saved story to compare with.
      const services = (memo.job?.story?.blocks ?? []).filter((b) => b.kind === "scope").flatMap((b) => b.cards.map((c) => c.bullets));
      r.checks.push(...checkPdf(pdf.text, pdf.pages, { ...expect, services, desk: s.desk }), ...(usesClaude ? checkStory(memo.job, pdf.text) : []));
      if (turn.names) r.checks.push(...checkNames(memo.job, pdf, turn.names));
      if (turn.paper) r.checks.push(...checkAgreement(pdf, await readPdf(turn.paper)));
      if (sc.memory && usesClaude) r.checks.push(pass("memory_apart", "Nothing from the memory's earlier job is in this proposal", !EARLIER_JOB.test(pdf.text.replace(/\s+/g, " ")), pdf.text.replace(/\s+/g, " ").match(EARLIER_JOB)?.[0] ?? "none"));
      if (turn.onlyAmount) {
        const flat = (t) => t.replace(/\s+/g, " ").trim(), want = flat(memo.text).replaceAll(...turn.onlyAmount);
        const a = want.split(" "), b = flat(pdf.text).split(" "), at = a.findIndex((w, i) => w !== b[i]);
        r.checks.push(pass("only_amount", "The price is the only word in the document that changed", want === flat(pdf.text), at < 0 ? "" : `“${a.slice(at, at + 8).join(" ")}” became “${b.slice(at, at + 8).join(" ")}”`));
      }
      if (turn.pictures) r.checks.push(...checkPictures(memo.job, (await table(page, "assets")).filter((a) => a.proposalId === memo.job.id && a.kind !== "agreement"), pdf, turn.pictures));
      writeFileSync(join(OUT, `${name}.story.json`), JSON.stringify(memo.job.story ?? null, null, 1));
      const hidden = JSON.stringify(pdf.meta) + pdf.suggested;
      r.checks.push(pass("pdf_meta", "File name and properties hold nothing private", !/margin|profit|cost|negotiat|sk-ant/i.test(hidden), pdf.suggested));
      if (turn.changesText && usesClaude) r.checks.push(pass("text_changed", "The wording really changed", pdf.text !== memo.text));
      memo.text = pdf.text;
      memo.pageOne = pdf.pages[0].text;
      writeFileSync(join(OUT, `${name}.txt`), pdf.text);
    }
    if (turn.say && before) [memo.beforeEdit, memo.beforeJob] = [factsOf(before), before];
  } catch (e) {
    r.checks.push(pass("step", "The step finished", false, e.message.split("\n")[0]));
    await shot(s, `${name}-stopped`);
  } finally {
    await Promise.allSettled(s.pending);
    r.calls = s.calls.slice(from);
    // Answers about real places can name people, so they aren't kept. Everything else is made up.
    if (!turn.field) r.calls.forEach((c, i) => c.answer && writeFileSync(join(OUT, `${name}.answer${i + 1}.json`), c.answer));
    if ((turn.say || turn.notes || turn.asksClaude || turn.style || turn.import || turn.ask || turn.file || turn.who) && usesClaude) {
      const good = r.calls.filter((c) => c.status === 200 && (ENGINE === "simulated" || c.requestId));
      r.checks.push(pass("live_call", ENGINE === "simulated" ? "A simulated reply was used" : `${AI.name} answered: HTTP 200 with a request ID`, good.length > 0, good.map((c) => `${c.requestId} ${c.model}`).join(", ") || r.calls.map((c) => `${c.status} ${c.error ?? ""}`).join(", ") || "no calls"));
    }
    const wrote = r.calls.filter((c) => c.status === 200 && !/pictures|customer's message|learns a style|reads a document|a map|^sorts/.test(c.task ?? "") && c.task !== "other");
    if (wrote.length) r.checks.push(pass("memory_sent", sc.memory ? "Every request that reads notes, designs or writes carried the master memory" : "Without a master memory the general writing rules were used", wrote.every((c) => c.memory === !!sc.memory), wrote.map((c) => `${c.task}: ${c.memory ? "with" : "without"}`).join(", ")));
    if (!usesClaude) r.checks.push(pass("no_calls", "Nothing was sent to Claude", r.calls.length === 0 && !s.pings.length, `${r.calls.length} calls`));
  }
  return r;
}

/** Locks one section, then rewrites (or, without Claude, edits) another. Everything else must stay. */
async function sectionTools(s, name, before) {
  const { page } = s, out = [];
  const texts = (p) => Object.fromEntries((p.story?.blocks ?? []).map(({ locked, ...b }) => [b.id, JSON.stringify(b)]));
  await page.getByRole("button", { name: "Rewrite or lock a section" }).click();
  const sheet = page.getByRole("dialog", { name: "Sections" });
  await sheet.waitFor();
  // Lock the opening paragraph; the section after it is the one to rewrite.
  const opening = await sheet.getByRole("listitem").evaluateAll((rows) => rows.findIndex((r) => /^paragraph/i.test(r.innerText.trim())));
  await sheet.getByRole("listitem").nth(Math.max(0, opening)).getByRole("button", { name: /^Lock section: / }).click();
  await sheet.getByRole("button", { name: /^Unlock section: / }).first().waitFor();
  const start = await jobOf(page);
  const locked = start.story.blocks.filter((b) => b.locked);
  out.push(pass("lock", "One section is locked", locked.length === 1, locked.map((b) => b.kind).join(", ")));
  const off = start.design?.plan.leftOut ?? [], missing = start.story.blocks.filter((b) => off.includes(b.id)).length, marked = await sheet.getByText("Not on the pages").count();
  out.push(pass("left_out", "A section the design left out says so in the list", marked === missing, `${missing} left out, ${marked} marked`));
  // The next printed section that is wording, not a line the app keeps.
  const target = start.story.blocks.find((b, i) => i > opening && !b.locked && !off.includes(b.id) && ["paragraph", "callout", "checks", "steps", "note"].includes(b.kind));
  if (!target) return [...out, pass("rewrite", "There is a section to rewrite", false, start.story.blocks.map((b) => b.kind).join(", "))];
  const box = sheet.locator(`#ask-${target.id}`);
  const row = sheet.getByRole("listitem").nth(start.story.blocks.indexOf(target));
  await row.locator("button[aria-expanded]").first().click();
  await sleep(500);
  if (usesClaude) {
    await box.fill("Shorter, in plain words.");
    await row.getByRole("button", { name: `Rewrite with ${AI.name}` }).click();
  } else {
    const field = row.locator("label textarea").first();
    await field.fill(`${await field.inputValue()} Findings are written up after each route.`);
    await row.getByRole("button", { name: "Save wording" }).click();
  }
  const turns = before.chat.length;
  for (const until = Date.now() + WAIT; Date.now() < until && (await jobOf(page)).chat.length <= turns && !(await row.getByRole("alert").isVisible().catch(() => false)); ) await sleep(600);
  await shot(s, `${name}-sections`, false);
  const now = await jobOf(page), a = texts(start), b = texts(now);
  const changed = Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]);
  out.push(pass("rewrite", usesClaude ? `${AI.name} rewrote only that section` : "Only the edited section changed", changed.length === 1 && changed[0] === target.id, `${changed.length} changed: ${changed.map((k) => now.story.blocks.find((x) => x.id === k)?.kind ?? "removed").join(", ")}`));
  out.push(pass("lock_kept", "The locked section is word for word the same", locked.every((x) => a[x.id] === b[x.id])));
  await sheet.getByRole("button", { name: "Close" }).first().click();
  await sheet.waitFor({ state: "hidden" });
  return out;
}

/** The connection really drops: the browser itself is taken offline and brought back. The request must go out again by itself. */
async function offlineRetry(s, name, before) {
  const { page } = s, out = [], say = "Make the first paragraph one sentence shorter.";
  s.expected = true;
  await s.ctx.setOffline(true);
  await page.getByLabel("Message the proposal engine").fill(say);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await faultCard(page).waitFor({ timeout: 60_000 });
  const card = clean(await faultCard(page).innerText()).replace(/\s+/g, " ");
  await shot(s, `${name}-offline`, false);
  const during = await jobOf(page);
  out.push(pass("says_offline", "The message says there is no connection", /offline|connection/i.test(card), card));
  out.push(pass("nothing_local", "Nothing was written in Claude's place", during.chat.length === before.chat.length));
  out.push(pass("request_kept", "The request is still on screen", (await page.getByText(say).count()) > 0));
  out.push(pass("can_retry", "Retry is offered", await faultCard(page).getByRole("button", { name: "Retry" }).isVisible()));
  await s.ctx.setOffline(false);
  await faultCard(page).waitFor({ state: "hidden", timeout: 45_000 }).catch(() => {});
  const got = await reply(page, before.chat.filter((t) => t.role === "assistant").length);
  out.push(pass("retry", "The app reconnected and finished the request by itself", !!got.job, got.fault ?? ""));
  if (got.job) out.push(pass("once", "It made one revision, not two", got.job.chat.length === before.chat.length + 2, `${got.job.chat.length - before.chat.length} new messages`));
  s.expected = false;
  return out;
}

/** A key that stops working after it was saved. The API really rejects it; nothing here is faked. */
async function rejectedKey(s, memo) {
  const { page } = s;
  const r = { id: "R1", name: "A made-up key on purpose, then Retry with the real one", say: "Shorten the closing paragraph.", checks: [], calls: [] };
  const from = s.calls.length, refused = [];
  page.on("response", (x) => x.request().method() === "GET" && x.url().startsWith(API) && x.status() === 401 && refused.push(401));
  try {
    const before = memo.job;
    // A browser also reports a refusal it may not read.
    s.refusing = true;
    await setKey(page, AI.revoked);
    await page.reload();
    await settled(page);
    await page.getByLabel("Message the proposal engine").fill(r.say);
    const tap = () => page.getByRole("button", { name: "Send", exact: true }).click();
    await page.evaluate(() => {
      const from = performance.now(), log = (window.tapLog = []), name = (e) => e?.closest?.("button")?.getAttribute("aria-label") ?? e?.tagName;
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) document.addEventListener(type, (e) => log.push(`${Math.round(performance.now() - from)} ms ${type} on ${name(e.target)}, scrolled to ${Math.round(scrollY)}`), true);
    });
    await tap();
    // Right after it has opened, the page scrolls to the newest message by itself. A tap in this moment can miss. The words stay in the box then, and a person taps again.
    await sleep(1500);
    if ((await page.getByLabel("Message the proposal engine").inputValue()) === r.say) {
      console.log(`  R1: the first tap on Send did nothing: ${(await page.evaluate(() => window.tapLog)).join("; ") || "the page noticed no tap"}`);
      await tap();
    }
    await faultCard(page).waitFor({ timeout: 120_000 });
    const card = clean(await faultCard(page).innerText());
    await shot(s, "R1-fault");
    const now = await jobOf(page);
    r.checks.push(pass("says_why", "The app says that the made-up key was refused, and what to do", /key/i.test(card), card.replace(/\s+/g, " ")));
    r.checks.push(pass("nothing_local", "No on-device text was used in its place", now.chat.length === before.chat.length, `${now.chat.length} of ${before.chat.length} messages`));
    r.checks.push(pass("job_safe", "The last good proposal is untouched", !changedFacts(factsOf(before), factsOf(now)).length));
    r.checks.push(pass("request_kept", "The request is still there to retry", (await page.getByText(r.say).count()) > 0 || (await page.getByLabel("Message the proposal engine").inputValue()) === r.say));
    const codes = [...s.calls.slice(from).map((c) => c.status), ...refused];
    r.checks.push(pass("rejected", ENGINE === "simulated" ? "The refusal of the made-up key was simulated" : "The real API refused the made-up key", codes.includes(401), codes.join(", ")));
    s.refusing = false;
    await setKey(page, KEY);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await faultCard(page).getByRole("button", { name: "Retry" }).click();
    const got = await reply(page, before.chat.filter((t) => t.role === "assistant").length);
    r.checks.push(pass("retry", "Retry works once the key is good again", !!got.job, got.fault ?? ""));
    if (got.job) {
      r.checks.push(pass("once", "Retry made one revision, not two", got.job.chat.length === before.chat.length + 2, `${got.job.chat.length - before.chat.length} new messages`));
      memo.job = got.job;
    }
    await shot(s, "R1-retry");
  } catch (e) {
    r.checks.push(pass("step", "The step finished", false, e.message.split("\n")[0]));
    await shot(s, "R1-stopped");
  }
  await Promise.allSettled(s.pending);
  r.calls = s.calls.slice(from);
  return r;
}

/** The first proposal of each scenario, to compare unrelated jobs with each other. */
const jobs = {};

async function scenario(key) {
  const sc = SCENARIOS[key];
  const out = { key, title: sc.title, device: sc.device, turns: [], errors: [] };
  report.scenarios.push(out);
  const s = await open(sc.device);
  try {
    await setup(s);
    if (usesClaude) {
      // Claude is there from the start. The other one is picked the way a rep does it.
      const first = AI.id === "claude" ? [] : [await pick(s, key)];
      const c = await connect(s, key);
      await Promise.allSettled(s.pending);
      out.turns.push({ id: `${key}0`, name: "Connect", checks: [...first, c], calls: s.calls.slice() });
      // Without a working connection there is nothing real to test, so stop here instead of testing something else.
      if (c.status === "fail") throw new Error(`${AI.name} is not connected: ${c.detail}`);
      const says = await status(s, /connected/i);
      out.turns[0].checks.push(pass("status", `The home screen shows ${AI.name} connected`, new RegExp(`^${AI.name} connected$`, "i").test(says), says));
      out.turns[0].checks.push(pass("ping", "The connection check was answered", s.pings.some((p) => p.status === 200), s.pings.map((p) => `${p.status} ${p.path}`).join(", ") || "no check was made"));
      out.turns[0].checks.push(...(await masterMemory(s, key, !!sc.memory)));
    } else out.turns.push({ id: `${key}0`, name: "Not connected", checks: await refusesWithoutClaude(s, sc.turns[0].say), calls: s.calls.slice() });
    await go(s, "compose");
    const memo = { job: null, text: "", beforeEdit: null };
    for (const turn of sc.turns) {
      if (turn.claudeOnly && !usesClaude) continue;
      log(`${turn.id} ${turn.name}: started`);
      const r = await doTurn(s, sc, turn, memo);
      out.turns.push(r);
      const bad = r.checks.filter((c) => c.status === "fail");
      log(`${turn.id} ${turn.name}: ${bad.length ? `${bad.length} of ${r.checks.length} checks FAILED` : `${r.checks.length} checks passed`}${r.seconds ? ` (${r.seconds} s)` : ""}${sc.device === "phone" && report.phoneMemory ? `, pages up to ${report.phoneMemory} MB so far` : ""}`);
      for (const c of bad) log(`     ✗ ${c.label}: ${c.detail}`);
      if (!memo.job && !turn.style && !turn.intel) break;
      memo.first ??= memo.job;
    }
    if (usesClaude && sc.rejectedKey && memo.job) out.turns.push(await rejectedKey(s, memo));
    jobs[key] = memo.first;
  } catch (e) {
    out.turns.push({ id: `${key}!`, name: "Setup", checks: [pass("setup", "The scenario could start", false, e.message.split("\n")[0])], calls: [] });
    await shot(s, `${key}-stopped`, false);
  } finally {
    for (const url of s.preloads) {
      const status = await fetch(url).then((r) => r.status, () => 0);
      if (status !== 200) s.errors.push(`${url} answered ${status}`);
    }
    for (const url of s.outside) if (!(await opens(s.ctx, url, new URL(BASE).origin))) s.errors.push(`${new URL(url).hostname} can't be used from a browser: ${clean(url).slice(0, 200)}`);
    out.errors = [...new Set(s.errors)];
    const notes = [s.preloads.size && `${s.preloads.size} page preloads were cut off by moving to another page. Each of those files opens normally.`, s.outside.size && `${s.outside.size} requests to ${[...new Set([...s.outside].map((u) => new URL(u).hostname))].join(", ")} got no answer in time. The app went on without it, and it answers now.`].filter(Boolean);
    out.turns.push({ id: `${key}9`, name: "Browser console", checks: [pass("console", "No errors in the browser console", !out.errors.length, out.errors.join(" | ") || notes.join(" "))], calls: [] });
    await s.ctx.close();
  }
}

// ─────────────────────────── Run ───────────────────────────

/** The largest page of Safari's engine in MB. An iPhone ends a page that keeps growing, so every run records it. */
const pageMemory = () => {
  try {
    return Math.round(Math.max(0, ...execFileSync("ps", ["-eo", "rss=,comm="]).toString().split("\n").filter((l) => /WebProcess$/.test(l)).map((l) => parseInt(l, 10))) / 1024);
  } catch {
    return 0;
  }
};
const watch = setInterval(() => {
  const mb = pageMemory();
  if (mb > (report.phoneMemory ?? 0)) report.phoneMemory = mb;
}, 2000);

try {
  for (let i = 0; i < 50 && !(await fetch(BASE).then((r) => r.ok).catch(() => false)); i++) await sleep(200);
  const queue = Object.keys(SCENARIOS).filter((k) => (usesClaude || !SCENARIOS[k].claudeOnly) && (!SITE || !SCENARIOS[k].memory) && (!ONLY.length || ONLY.includes(k)));
  await Promise.all(Array.from({ length: PARALLEL }, async () => { for (let k; (k = queue.shift()); ) await scenario(k); }));
} finally {
  clearInterval(watch);
  for (const b of Object.values(browsers)) await b.close();
  server?.kill();
}
// Two food producers with mice at the dock are still two customers.
const pairs = [["E", "K"], ["G", "K"], ["E", "G"], ["F", "I"]].filter(([a, b]) => jobs[a] && jobs[b]);
if (usesClaude && pairs.length)
  report.scenarios.push({
    key: "Z", title: "Unrelated jobs next to each other", device: "none", errors: [],
    turns: [{ id: "Z1", name: "No text carried over from one customer to another", calls: [], checks: pairs.map(([a, b]) => { const both = sharedSentences(jobs[a], jobs[b]); return pass(`shared_${a}${b}`, `Scenarios ${a} and ${b} share no sentence that Claude wrote`, !both.length, both[0] ?? "none"); }) }],
  });
report.scenarios.sort((a, b) => a.key.localeCompare(b.key));
report.finishedAt = new Date().toISOString();
const ok = writeReport(report, OUT);
process.exit(ok ? 0 : 1);
