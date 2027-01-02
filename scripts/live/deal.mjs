/**
 * The internal side of a deal, used the way a rep uses it: the worksheet, the Negotiation Assistant and
 * the branch handoff. The expected figures are written out in scenarios.mjs, worked out by hand.
 */
import { join } from "node:path";
import { amountsIn, changedFacts, factsOf, inUnits } from "./checks.mjs";
import { readPdf } from "./pdf.mjs";

const usd = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0 })}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flat = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const TITLE = { keep: "Keep current terms", accept: "Accept the request", counter: "Counteroffer" };
/** Words that may only appear on internal screens. */
const PRIVATE = /\b(?:margins?|profit\w*|commissions?|mark-?up|labor (?:cost|hours?)|hourly (?:cost|rate)|our costs?|target (?:margin|price|profit)|our target|floor price|walk[- ]away|concession|worksheet|negotiat\w+)\b/i;
const PROMISES = /\b(?:guarantee\w*|same[- ]day|within \d+ (?:hours?|days?)|24[- ]?hour|eradicat\w+|eliminat\w+|pest[- ]free)\b/i;

/** Waits until something on screen has settled into the expected state, and returns what it says. */
async function until(read, good, ms = 15_000) {
  let last = "";
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
    last = await read().catch(() => "");
    if (good(last)) break;
  }
  return last;
}
/** A plain text has to be there word for word. Where Claude chooses the words, a pattern says what has to be there. */
const lacking = (list, t) => list.filter((x) => (x instanceof RegExp ? !x.test(t) : !inUnits(t).toLowerCase().includes(inUnits(x).toLowerCase())));
const has = (list) => (t) => !lacking(list, t).length;
/** A panel over the screen, or a page of its own where the desktop look has one. */
const sheet = (page) => page.locator('[role="dialog"], [data-testid="desk-panel"]').last();
/** A step that stopped halfway must not take the following ones with it. */
async function clear(page) {
  for (let i = 0; i < 4 && (await page.getByRole("dialog").count()); i++) {
    await page.keyboard.press("Escape");
    await sleep(500);
  }
}
async function close(page) {
  const back = page.getByTestId("desk-panel").getByRole("button", { name: "Back to proposal" }).first();
  if (await back.isVisible().catch(() => false)) return back.click();
  await sheet(page).getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
}
/** Nothing in the saved proposal moved while options were only being looked at. */
const same = (h, before, after) => h.pass("untouched", "The proposal is exactly as it was", JSON.stringify({ ...before, updatedAt: 0 }) === JSON.stringify({ ...after, updatedAt: 0 }), changedFacts(factsOf(before), factsOf(after)).join("; "));

// ─────────────────────────── Price & Profit ───────────────────────────

/** Answers whatever the worksheet still needs, in the order it asks. */
async function answer(box, costs) {
  const q = box.getByTestId("profit-question"), asked = [];
  for (let i = 0; i < 15 && (await q.count()); i++) {
    const text = await flat(q);
    asked.push(text.replace(/^.*?to go /i, "").slice(0, 70));
    if (/how long/i.test(text)) {
      // The rep knows it, or takes what the app offers: its planning estimate, or the time of a regular service.
      const minutes = /first service/i.test(text) ? costs.first : costs.time;
      const offer = q.getByRole("button", { name: /^(?:Use the planning estimate|Same as a regular service)/ });
      if (minutes == null && (await offer.count())) await offer.first().click();
      else {
        await q.getByLabel(/, hours$/).fill(String(Math.floor((minutes ?? 60) / 60)));
        await q.getByLabel(/, minutes$/).fill(String((minutes ?? 60) % 60));
        await q.getByRole("button", { name: "Save", exact: true }).click();
      }
      await until(async () => ((await q.count()) ? flat(q) : "answered"), (t) => t !== text, 6000);
      continue;
    }
    const money = q.locator('input[inputmode="decimal"]').first();
    const value = /one hour of labor/i.test(text) ? costs.wage : /supplies and materials/i.test(text) ? costs.supplies : /cost to buy/i.test(text) ? costs.device : /sales commission/i.test(text) ? costs.sales : null;
    if (value) {
      await money.fill(String(value));
      await q.getByRole("button", { name: "Save", exact: true }).click();
    } else await q.getByRole("button", { name: /^None$|^No cost$/ }).click();
    await until(async () => ((await q.count()) ? flat(q) : "answered"), (t) => t !== text, 6000);
  }
  return asked;
}
/** Hours and target, set where a rep would set them. */
async function setTime(box, costs) {
  await box.getByRole("button", { name: /^Cost details/ }).click();
  if (costs.crew) {
    await box.getByRole("button", { name: /Change .*Work on site/ }).first().click();
    for (const [label, v] of [["People", costs.crew[0]], ["Hours a day", costs.crew[1]], ["Days", costs.crew[2]]]) await box.getByLabel(label, { exact: true }).fill(String(v));
  } else {
    await box.getByRole("button", { name: /Change .*Service visits/ }).first().click();
    await box.getByLabel("Minutes besides devices").fill(String(costs.fixed));
    await box.getByLabel(/^Minutes per /).fill(String(costs.each));
  }
  await box.getByRole("button", { name: "Save", exact: true }).click();
  if (costs.target) {
    // A computer shows the comparison and the target without a tap.
    if (await box.getByLabel("Target margin").isHidden().catch(() => true)) await box.getByRole("button", { name: /^What if/ }).click();
    await box.getByLabel("Target margin").fill(String(costs.target));
  }
  await sleep(500);
}

async function worksheet(s, name, memo, turn, h) {
  const { page } = s, out = [];
  await page.getByRole("button", { name: "Check profitability" }).click();
  const box = sheet(page), figures = box.getByTestId("profit-figures");
  await figures.waitFor();
  const first = await flat(figures);
  // Before anything is answered the profit is unknown, not zero.
  out.push(h.pass("withheld", "Profit is withheld until the costs are known", s.desk ? /ESTIMATED PROFIT MARGIN —.*isn’t known yet/i.test(first) : /ESTIMATED PROFIT —/i.test(first) && /MARGIN —/i.test(first), first));
  const asked = await answer(box, turn.costs);
  out.push(h.pass("questions", "Only the missing costs were asked", asked.length > 0 && asked.length <= (turn.asksUpTo ?? 8), asked.join(" / ")));
  if (turn.costs.crew || turn.costs.fixed) await setTime(box, turn.costs);
  for (const [view, want] of Object.entries(turn.figures)) {
    const tab = box.getByRole("tab", { name: view, exact: true });
    if (await tab.count()) await tab.click();
    const got = await until(() => flat(figures), has(want));
    out.push(h.pass(`figures_${view}`, `${view}: ${want.join(", ")}`, !lacking(want, got).length, got));
  }
  if (turn.remind != null) {
    const text = await flat(box.getByTestId("worksheet"));
    out.push(h.pass("reminder", turn.remind ? "A manager review is suggested above $10,000" : "No review is suggested at this size", /Review suggested/i.test(text) === turn.remind, text.match(/(?:Review suggested|No reminder).{0,200}/i)?.[0] ?? ""));
  }
  await h.shot(s, `${name}-worksheet`, false);
  await close(page);
  out.push(same(h, memo.job, await h.jobOf(page)));
  const kept = JSON.stringify((await h.table(page, "proposals")).concat(await h.table(page, "versions")));
  out.push(h.pass("apart", "The costs are not stored in the proposal", !/"wage"|"supplies"|"production"/.test(kept)));
  return out;
}

// ─────────────────────────── Negotiation Assistant ───────────────────────────

async function openNegotiation(page) {
  await page.getByRole("button", { name: "Negotiate", exact: true }).click();
  const box = sheet(page);
  await box.getByText("Negotiation Assistant").first().waitFor();
  await sleep(500);
  return box;
}
const again = async (box) => {
  const fresh = box.getByRole("button", { name: "New request" });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();
  const edit = box.getByRole("button", { name: "Edit request" });
  if (await edit.isVisible().catch(() => false)) await edit.click();
};

/** The reason there is no comparison. A notice about the wording of a reply is not one, and without Claude one is always there. */
const stopped = (box) => box.getByRole("alert").filter({ hasNotText: "Use the standard reply" }).first();
/** Types the request and waits for the comparison, for a question, or for the reason there is neither. */
async function ask(s, box, turn, h) {
  await again(box);
  if (turn.percent) {
    await box.getByRole("tab", { name: "Discount" }).click();
    await box.getByRole("textbox", { name: "Discount", exact: true }).fill(String(turn.percent));
    await box.getByRole("button", { name: "Compare the options" }).click();
  } else {
    await box.getByRole("tab", { name: turn.described ? "Describe" : "Message" }).click();
    await box.getByLabel(turn.described ? "What do they want to change?" : "What did the customer write?").fill(turn.message);
    // Without Claude the rep has to choose the simpler reading for this one request.
    await box.getByRole("button", { name: h.usesClaude ? "Compare the options" : "Read it on this device instead" }).click();
  }
  return until(
    async () => ((await box.getByTestId("lead").isVisible().catch(() => false)) ? "compared" : (await box.getByText("One question first").isVisible().catch(() => false)) ? "question" : h.usesClaude && (await stopped(box).isVisible().catch(() => false)) ? `stopped: ${await flat(stopped(box))}` : ""),
    Boolean,
    h.WAIT,
  );
}

const card = (box, path) => box.getByTestId(`path-${path}`);
/** A phone shows each option on a card. A computer shows them as columns next to each other. */
const COLUMN = { keep: 1, accept: 2, counter: 3 };
const option = (s, box, path) => (s.desk ? box.getByTestId("scenarios").evaluate((t, i) => [...t.rows].map((r) => r.cells[i]?.innerText ?? "").join(" ").replace(/\s+/g, " ").trim(), COLUMN[path]) : flat(card(box, path)));
/** The columns have two decimals, so a tenth of a point is never lost. */
const asShown = (s, x) => (s.desk && typeof x === "string" ? x.replace(/^(\d+(?:\.\d+)?)%$/, (_, n) => `${Number(n).toFixed(2)}%`).replace(/^([\u2212+])(\d+(?:\.\d+)?) pts$/, (_, sign, n) => `${sign}${Number(n).toFixed(2)} points`) : x);
async function choose(s, box, path) {
  if (s.desk) await box.getByTestId("scenarios").getByRole("button").nth(COLUMN[path] - 1).click();
  else await card(box, path).getByRole("radio").click();
  await sleep(250);
}
/** The reply on screen for one option, once Claude has finished it. */
async function replyFor(s, box, path, h) {
  await choose(s, box, path);
  const field = box.getByLabel("Reply to the customer", { exact: true });
  const standard = box.getByRole("button", { name: "Use the standard reply" });
  const state = await until(async () => ((await field.isVisible().catch(() => false)) ? "written" : (await box.getByText(`${h.ai}’s wording wasn’t used`).isVisible().catch(() => false)) ? "refused" : !h.usesClaude && (await standard.isVisible().catch(() => false)) ? "standard" : ""), Boolean, h.WAIT);
  if (state === "standard") {
    await standard.click();
    await field.waitFor({ timeout: 8000 });
  }
  const panel = box.locator(".card").filter({ hasText: "Reply to the customer" }).last();
  return { text: state === "refused" ? "" : await field.inputValue().catch(() => ""), by: await flat(panel).catch(() => "") };
}

function replyChecks(path, r, want, h) {
  const t = r.text, out = [];
  out.push(h.pass(`reply_${path}`, `“${TITLE[path]}”: ${h.usesClaude ? `${h.ai} wrote a reply` : "a standard reply is offered"}`, t.length > 40 && (h.usesClaude ? r.by.includes(`Written by ${h.ai}`) : /without (?:Claude|OpenAI)/i.test(r.by)), t || r.by));
  const found = [...new Set(amountsIn(t))];
  out.push(h.pass(`reply_${path}_price`, `“${TITLE[path]}”: only the right prices`, want.must.every((c) => found.includes(c)) && found.every((c) => [...want.must, ...(want.may ?? [])].includes(c)), found.map(usd).join(", ") || "no price"));
  const secret = t.match(PRIVATE)?.[0];
  out.push(h.pass(`reply_${path}_private`, `“${TITLE[path]}”: nothing internal`, !secret, secret ?? "none"));
  const bad = t.match(/!|—|\[[A-Z]{2,}\]|\p{Extended_Pictographic}/u)?.[0] ?? t.match(PROMISES)?.[0];
  out.push(h.pass(`reply_${path}_style`, `“${TITLE[path]}”: no promises, placeholders or decorations`, !bad, bad ?? "none"));
  if (want.says) out.push(h.pass(`reply_${path}_says`, `“${TITLE[path]}”: describes the right service`, want.says.every((re) => re.test(t)), t));
  if (want.never) out.push(h.pass(`reply_${path}_never`, `“${TITLE[path]}”: nothing from another option`, !want.never.some((re) => re.test(t)), t));
  return out;
}

/** What went to Claude for this step: the customer's terms, never a cost, a margin or a new price. */
function sentChecks(calls, turn, h) {
  const sent = calls.map((c) => c.sent ?? "").filter((t) => /CURRENT TERMS/.test(t));
  // A question Claude asked itself goes back with the rep's answer. It is Claude's wording, not the rep's figures.
  const word = sent.map((t) => t.replace(/Answer to “[^”]*”/g, "").match(PRIVATE)?.[0]).find(Boolean);
  const number = sent.flatMap((t) => (turn.secrets ?? []).filter((n) => t.includes(n)));
  const out = [h.pass("sent_private", `No cost, margin or target was sent to ${h.ai}`, sent.length > 0 && !word && !number.length, word ?? (number.join(", ") || `${sent.length} requests read`))];
  if (turn.newPrice) out.push(h.pass("sent_price", `The new price was not sent to ${h.ai}`, !sent.some((t) => t.includes(turn.newPrice)), turn.newPrice));
  return out;
}

async function negotiate(s, name, memo, turn, h) {
  const { page } = s, out = [], from = s.calls.length;
  const box = await openNegotiation(page);
  let state = await ask(s, box, turn, h);
  if (turn.question) {
    const q = await flat(box);
    out.push(h.pass("question", "An unclear request gets one question, not a guess", state === "question" && !(await box.getByTestId(s.desk ? "scenarios" : "path-keep").count()), q.match(/One question first (.{0,200})/i)?.[1] ?? state));
    await h.shot(s, `${name}-question`, false);
    if (state === "question") {
      await box.getByLabel("Your answer").fill(turn.question);
      await box.getByRole("button", { name: "Answer", exact: true }).click();
      state = await until(async () => ((await box.getByTestId("lead").isVisible().catch(() => false)) ? "compared" : ""), Boolean, h.WAIT);
    }
  }
  out.push(h.pass("compared", "The request was read and compared", state === "compared", state));
  if (state !== "compared") {
    await h.shot(s, `${name}-stopped`, false);
    await close(page);
    return out;
  }
  if (turn.costs) await answer(box, turn.costs);
  const read = await flat(box.locator(".card").filter({ hasText: "What changed?" }).first());
  if (turn.cites) out.push(h.pass("cites", "It shows their sentence next to the current term", !lacking(turn.cites, read).length, read));
  if (h.usesClaude && !turn.percent) out.push(h.pass("read_by", `Read by ${h.ai}`, read.includes(`Read by ${h.ai}`), read.match(/Read (?:by|on) .{0,60}/)?.[0] ?? ""));
  if (turn.lead) {
    const lead = await until(() => flat(box.getByTestId("lead")), (t) => inUnits(t) === inUnits(turn.lead));
    out.push(h.pass("lead", "The decision comes first, with the right figures", inUnits(lead) === inUnits(turn.lead), lead));
  }
  for (const [path, want] of Object.entries(turn.paths ?? {})) {
    const shown = want.map((x) => asShown(s, x)), got = await until(() => option(s, box, path), has(shown));
    out.push(h.pass(`path_${path}`, `${TITLE[path]}: ${shown.join(", ")}`, !lacking(shown, got).length, got));
  }
  await sleep(700); // the rows have settled
  await h.shot(s, `${name}-options`, false);
  for (const [path, want] of Object.entries(turn.replies ?? {})) out.push(...replyChecks(path, await replyFor(s, box, path, h), want, h));
  await box.getByLabel("Reply to the customer", { exact: true }).scrollIntoViewIfNeeded().catch(() => {});
  await h.shot(s, `${name}-reply`, false);
  // Copying puts only the customer's text on the clipboard.
  const shown = await box.getByLabel("Reply to the customer", { exact: true }).inputValue().catch(() => "");
  await box.getByRole("button", { name: "Copy reply" }).click();
  await sleep(300);
  const copied = await page.evaluate(() => window.__copied ?? null);
  out.push(h.pass("copy", "Copy reply copies only the reply", !!shown && copied === shown, copied ?? "nothing copied"));
  // Looking at the exact change and cancelling leaves everything alone.
  await box.getByRole("button", { name: "Review change" }).click();
  await box.getByRole("button", { name: "Apply revision" }).waitFor({ timeout: 20_000 });
  out.push(h.pass("confirm", "A change needs a deliberate yes", await box.getByRole("button", { name: "Apply revision" }).isDisabled()));
  await box.getByRole("button", { name: "Cancel" }).click();
  await close(page);
  out.push(same(h, memo.job, await h.jobOf(page)));
  if (h.usesClaude) {
    await Promise.allSettled(s.pending);
    out.push(...sentChecks(s.calls.slice(from), turn, h));
  }
  return out;
}

/** After a change is applied, Claude goes over the wording by itself. The rep does nothing, and no term may move. */
export async function rewritten(s, box, h) {
  const line = box.getByTestId("refresh-state");
  await line.waitFor({ timeout: 15_000 });
  if (!h.usesClaude) return [h.pass("refresh_plain", "Without Claude it says that the wording is plain for now", /plain for now/i.test(await flat(line)), await flat(line))];
  const agreed = factsOf(await h.jobOf(s.page));
  const said = await until(() => flat(line), (t) => !/is updating/i.test(t), h.WAIT);
  const job = await h.jobOf(s.page), last = job.chat.at(-1), moved = changedFacts(agreed, factsOf(job));
  return [
    h.pass("refreshed", `${h.ai} updated the wording by itself`, said.includes(`${h.ai} updated the wording`) && last.role === "assistant" && last.mode === "ai", `${said} ${last.text}`),
    h.pass("refresh_kept", "No price, count, schedule or term moved while it did", !moved.length, moved.join("; ")),
  ];
}

/** The comparison is still there after closing it. Choose a path, read the exact change, confirm it. */
async function apply(s, name, memo, turn, h) {
  const { page } = s, out = [];
  const box = await openNegotiation(page);
  await box.getByTestId("lead").waitFor({ timeout: 15_000 });
  out.push(h.pass("remembered", "The comparison is still there after closing it", true));
  await choose(s, box, turn.path);
  await box.getByRole("button", { name: "Review change" }).click();
  await box.getByRole("button", { name: "Apply revision" }).waitFor({ timeout: 20_000 });
  const review = await flat(box);
  out.push(h.pass("review", `The exact change is shown first: ${turn.shows.join(", ")}`, !lacking(turn.shows, review).length, lacking(turn.shows, review).join(", ") || "all shown"));
  await h.shot(s, `${name}-review`, false);
  await box.getByRole("checkbox").check();
  await box.getByRole("button", { name: "Apply revision" }).click();
  await box.getByRole("button", { name: "Done", exact: true }).waitFor({ timeout: 30_000 });
  const done = await flat(box), job = await h.jobOf(page);
  out.push(h.pass("version", "It is saved as a new version", (job.quote?.version ?? 0) > (memo.job.quote?.version ?? 0), done.match(/This is version \d+/)?.[0] ?? done.slice(0, 200)));
  out.push(...(await rewritten(s, box, h)));
  await h.shot(s, `${name}-applied`, false);
  memo.beforeDeal = memo.job;
  await box.getByRole("button", { name: "Done", exact: true }).click();
  return out;
}

async function undoDeal(s, name, memo, turn, h) {
  const { page } = s;
  await page.reload({ waitUntil: "load" });
  await h.settled(page);
  const box = await openNegotiation(page);
  const undo = box.getByRole("button", { name: "Undo", exact: true });
  const seen = await flat(box);
  await undo.click();
  // The finished PDF is read at the same moment. On a slow machine the undo takes its turn after it.
  await undo.waitFor({ state: "hidden", timeout: 20_000 }).catch(() => {});
  await sleep(500);
  const now = await h.jobOf(page), moved = changedFacts(factsOf(memo.beforeDeal), factsOf(now));
  const told = moved.length ? ` | before: ${seen.slice(0, 300)} | after: ${(await flat(box).catch(() => "closed")).slice(0, 300)} | messages: ${(await page.locator('[role="status"], [role="alert"]').allInnerTexts()).join(" / ").replace(/\s+/g, " ").slice(0, 300)}` : "";
  await close(page);
  return [h.pass("undo", "Undo works after reopening and brings back every term", !moved.length, moved.join("; ") + told)];
}

// ─────────────────────────── Review and Operations handoff ───────────────────────────

const row = (page) => page.getByRole("button", { name: /^Operations handoff/ });
const state = (box) => flat(box.getByTestId("handoff-state").locator("xpath=.."));

async function handoff(s, name, memo, turn, h) {
  const { page } = s, out = [];
  const id = memo.job.id;
  await page.getByRole("link", { name: "Review and approve" }).click();
  await row(page).waitFor({ timeout: 30_000 });
  await until(async () => String(await page.getByRole("button", { name: "Download PDF" }).isEnabled()), (t) => t === "true", 60_000);
  await h.shot(s, `${name}-review`);
  // The customer's view shows the pages and nothing else.
  await page.getByRole("button", { name: "Customer preview" }).click();
  await sleep(700);
  const view = await flat(sheet(page));
  out.push(h.pass("preview", "Customer preview shows only the pages", !PRIVATE.test(view) && !/edit|approve|delete/i.test(view), view));
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});

  const look = (id, label, text, want, never = []) => out.push(h.pass(id, label, !lacking(want, text).length && !never.some((re) => re.test(text)), [...lacking(want, text).map((x) => `missing: ${x}`), ...never.map((re) => text.match(re)?.[0]).filter(Boolean).map((x) => `found: ${x}`)].join("; ") || "all there"));
  const never = [/\$/, PRIVATE, ...(turn.never ?? [])];
  await row(page).click();
  const box = sheet(page);
  await box.getByTestId("handoff-state").waitFor();
  out.push(h.pass("state_preview", "Before the sale it is a preview", /Preview, not sold/i.test(await state(box)), await state(box)));
  look("kickoff", `Kickoff sheet: ${turn.sheet.join(", ")}`, await flat(box.getByTestId("kickoff")), turn.sheet, never);
  if (turn.asks) {
    // What the quote doesn't say is asked, never made up.
    const folded = box.getByRole("button", { name: /\d+ open questions?/ });
    if (await folded.count()) await folded.click();
    await sleep(500);
    look("asks", `Open questions: ${turn.asks.join(", ")}`, await flat(box), turn.asks);
  }
  await h.shot(s, `${name}-kickoff`, false);
  await box.getByRole("tab", { name: "Email" }).click();
  const subject = await box.getByLabel("Subject", { exact: true }).inputValue();
  await box.getByRole("button", { name: "Copy email" }).click();
  await sleep(300);
  look("email", "The branch email has the work and no figures", `${subject} ${(await page.evaluate(() => window.__copied ?? "")).replace(/\s+/g, " ")}`, ["Preview, not sold", ...(turn.email ?? [])], never);
  await box.getByRole("tab", { name: "Kickoff sheet" }).click();
  const print = async (file, want) => {
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), box.getByRole("button", { name: /^Share (?:draft|the sheet)$/ }).click()]);
    const path = join(h.OUT, `${file}.pdf`);
    await d.saveAs(path);
    const pdf = await readPdf(path);
    h.picture(path, file);
    look(`pdf_${file}`, `Printed kickoff sheet: ${want.join(", ")}`, pdf.text.replace(/\s+/g, " "), want, never);
    out.push(h.pass(`pdf_${file}_marked`, "Marked internal in the file name and on every page", /^INTERNAL/.test(d.suggestedFilename()) && pdf.pages.length > 0 && (pdf.text.match(/INTERNAL\. FOR THE BRANCH ONLY\./g) ?? []).length === pdf.pages.length, `${d.suggestedFilename()}, ${pdf.pages.length} page(s)`));
  };
  if (!turn.sell) {
    await print(`${name}-kickoff`, ["PREVIEW, NOT SOLD", ...turn.sheet]);
    await close(page);
    await h.go(s, `compose?id=${id}`);
    return out;
  }

  // The sale is recorded once, with a deliberate yes, and the handoff belongs to that version.
  await box.getByRole("button", { name: "Record sale" }).click();
  out.push(h.pass("sale_confirm", "Recording the sale needs a deliberate yes", await box.getByRole("button", { name: "Record sale" }).last().isDisabled()));
  await box.getByRole("checkbox").check();
  await box.getByRole("button", { name: "Record sale" }).last().click();
  const sold = await until(() => state(box), (t) => /not released/i.test(t));
  const version = (await h.jobOf(page)).sold?.version;
  out.push(h.pass("sold", "The sold version is on record", version === memo.job.quote.version, `${sold} (version ${version})`));
  const release = async (n, confirm) => {
    const button = box.getByRole("button", { name: new RegExp(`^Release version ${n}`) });
    await until(async () => String(await button.last().isEnabled()), (t) => t === "true", 60_000);
    await button.last().click();
    await sleep(400);
    if (confirm) await box.getByRole("checkbox").check();
    await button.last().click();
    return until(() => state(box), (t) => /released/i.test(t) && !/not released/i.test(t));
  };
  const released = await release(version, false);
  out.push(h.pass("released", `Version ${version} is released to the branch`, /released/i.test(released) && !/not released/i.test(released), released));
  await print(`${name}-kickoff`, ["SOLD, RELEASED", ...turn.sheet]);
  await close(page);

  // A change after the sale is an amendment, and the branch keeps the old sheet until the new one is released.
  if (turn.amend) {
    const n = await openNegotiation(page);
    const got = await ask(s, n, turn.amend, h);
    out.push(h.pass("amend_read", "The change was read and compared", got === "compared", got));
    if (got !== "compared") return out;
    await replyFor(s, n, turn.amend.path, h);
    await n.getByRole("button", { name: "Review change" }).click();
    await n.getByRole("button", { name: "Apply revision" }).waitFor({ timeout: 20_000 });
    out.push(h.pass("amend_says", "It says this amends a sold deal", /Amendment to a sold deal/i.test(await flat(n)), ""));
    await n.getByRole("checkbox").check();
    await n.getByRole("button", { name: "Apply revision" }).click();
    await n.getByRole("button", { name: "Done", exact: true }).waitFor({ timeout: 30_000 });
    out.push(...(await rewritten(s, n, h)));
    await n.getByRole("button", { name: "Done", exact: true }).click();
    await until(async () => flat(row(page)), (t) => /Changed/i.test(t), 10_000);
    out.push(...(await h.settleLocked(s)));
    await row(page).click();
    out.push(h.pass("amended", "The handoff says the deal changed since the release", /changed|amend/i.test(await state(box)), await state(box)));
    look("changes", `What changed for the branch: ${turn.amend.changes.join(", ")}`, await flat(box.getByTestId("work-changes")), turn.amend.changes, [/\$/, PRIVATE]);
    const next = (await h.jobOf(page)).quote.version;
    const twice = await release(next, true);
    out.push(h.pass("released_again", `Version ${next} is released`, /released/i.test(twice) && !/not released/i.test(twice), twice));
    await print(`${name}-amended`, [`WHAT CHANGED SINCE VERSION ${version}`, ...turn.amend.sheet]);
    await close(page);
    const job = await h.jobOf(page);
    out.push(h.pass("sold_kept", "The sold version stays on record", job.sold?.version === version && job.handoff?.released?.version === next, `sold ${job.sold?.version}, released ${job.handoff?.released?.version}`));
  }
  await page.getByRole("button", { name: "Approved", exact: true }).click();
  const approved = await until(() => flat(page.getByText(/Version \d+ approved/).first()), Boolean, 10_000);
  out.push(h.pass("approved", "The approval names the version", approved.includes(`Version ${(await h.jobOf(page)).quote.version} approved`), approved));
  await page.reload({ waitUntil: "load" });
  await h.settled(page);
  const after = await until(() => flat(row(page)), Boolean, 20_000);
  out.push(h.pass("kept", "Still released after reopening", /Released/i.test(after), after));
  await h.go(s, `compose?id=${id}`);
  return out;
}

const steps = { worksheet, negotiate, apply, undo: undoDeal, handoff };
export const DEAL = Object.fromEntries(Object.entries(steps).map(([name, run]) => [name, async (s, ...rest) => (await clear(s.page), run(s, ...rest))]));
