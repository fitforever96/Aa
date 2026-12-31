/** The desktop look of the six Commercial screens, used the way a rep uses it. The AI behind it is the same as everywhere else. */
import { join } from "node:path";
import { answer as intelAnswer, sound } from "./intel.mjs";
import { readPdf } from "./pdf.mjs";
import { changedFacts, factsOf } from "./checks.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const flat = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
/** Which Commercial screen has the desktop look right now. Empty = the look every other screen has. */
export const look = (page) => page.evaluate(() => document.querySelector(".psx-shell")?.getAttribute("data-psx-desktop") ?? "");
const outside = (page) => page.evaluate(() => document.documentElement.hasAttribute("data-psx-desktop") || document.body.hasAttribute("data-psx-desktop") || !!document.querySelector("[role=dialog] [data-psx-desktop], [data-psx-desktop] [role=dialog]"));
export const panel = (page) => page.getByTestId("desk-panel");
export const rail = (page, name) => page.locator("aside").getByRole("link", { name, exact: true });
export const until = async (read, ok, ms = 20_000) => {
  let last;
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (ok((last = await read().catch(() => "")))) return last;
  return last;
};
export const lacking = (list, t) => list.filter((x) => !(x instanceof RegExp ? x.test(t) : t.includes(x)));
/** Nothing in the saved proposal moved, apart from where the rep is in it and what is named here. */
export const same = (h, before, after, but = []) => {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !["updatedAt", "wizardStep", "handoff", ...but].includes(k) && JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
  return h.pass("untouched", "The proposal is exactly as it was", !keys.length, [...keys, ...changedFacts(factsOf(before), factsOf(after))].join("; "));
};
export const saved = async (h, page, memo) => (await h.table(page, "proposals")).find((p) => p.id === memo.job.id);
export const PRIVATE = /margin|profit|worksheet|negotiat|commission|internal/i;
export const wide = async (h, page) => h.pass("fits", "Nothing is wider than the window", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
const WIDE = { width: 1440, height: 900 }, NARROW = { width: 1199, height: 900 };

/** Answers what the worksheet asks, then sets the time for a service on its own line. Returns what was asked. */
export async function fillCosts(page, box, c) {
  const q = box.getByTestId("profit-question"), asked = [];
  for (let i = 0; i < 12 && (await q.count()); i++) {
    const text = await flat(q);
    asked.push(text.replace(/^.*?to go /i, "").slice(0, 60));
    if (/how long/i.test(text)) {
      await q.getByLabel(/, hours$/).fill(String(Math.floor(c.time / 60)));
      await q.getByLabel(/, minutes$/).fill(String(c.time % 60));
      await q.getByRole("button", { name: "Save", exact: true }).click();
      await until(async () => ((await q.count()) ? flat(q) : "answered"), (t) => t !== text, 6000);
      continue;
    }
    const money = q.locator('input[inputmode="decimal"]').first();
    const value = /one hour of labor/i.test(text) ? c.wage : /supplies and materials/i.test(text) ? c.supplies : /sales commission/i.test(text) ? c.sales : /travel/i.test(text) ? c.travel : null;
    if (value) {
      await money.fill(String(value));
      await q.getByRole("button", { name: "Save", exact: true }).click();
    } else await q.getByRole("button", { name: /^None$|^No cost$/ }).click();
    await until(async () => ((await q.count()) ? flat(q) : "answered"), (t) => t !== text, 6000);
  }
  // Each line of the worksheet is changed where it stands.
  await box.getByRole("button", { name: /^Change .*Service visits/ }).first().click();
  await box.getByLabel("Minutes besides devices").fill(String(c.fixed));
  await box.getByLabel(/^Minutes per /).fill(String(c.each));
  await box.getByRole("button", { name: "Save", exact: true }).click();
  return asked;
}

/** Every figure of the negotiation that is on screen. */
const figures = async (page) => ({
  text: await flat(panel(page)),
  marks: await panel(page).locator(".psx-grid i").evaluateAll((all) => ({ all: all.length, same: all.filter((x) => x.dataset.is === "same").length, extra: all.filter((x) => x.dataset.is === "extra").length })),
  reply: await panel(page).getByLabel("Reply to the customer").inputValue().catch(() => ""),
});

const steps = {
  /** The notes go into the Dashboard, and the AI writes the proposal. */
  async start(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "");
    out.push(h.pass("look", "The Dashboard has the desktop look", (await until(() => look(page), (x) => x === "dashboard")) === "dashboard", await look(page)));
    out.push(h.pass("ai", `The Dashboard shows ${h.ai} as the AI in use`, await page.getByRole("tab", { name: h.ai, exact: true }).getAttribute("aria-selected") === "true"));
    await page.getByLabel("Describe the proposal you need").fill(turn.notes);
    await h.shot(s, `${name}-dashboard`, false);
    await page.getByRole("button", { name: "Start draft" }).click();
    const got = await h.reply(page, 0);
    if (got.fault) return [...out, h.pass("reply", "The request was answered", false, got.fault)];
    memo.job = got.job;
    return [...out, h.pass("reply", "The proposal was written from the notes on the Dashboard", true), h.pass("old_look", "The chat keeps the look it had", (await look(page)) === "")];
  },

  async home(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "");
    const hero = page.getByRole("region", { name: "Current account" });
    await hero.waitFor({ timeout: 15_000 });
    const said = await flat(hero), drawn = await hero.locator("img").evaluate((i) => i.complete && i.naturalWidth > 500).catch(() => false);
    out.push(h.pass("hero", "The proposal worked on last leads the page", said.includes(turn.customer), said));
    out.push(h.pass("art", "A warehouse has its drawing, which only decorates", drawn && (await hero.locator("img").getAttribute("alt")) === ""));
    out.push(h.pass("deal", `Scope, schedule and price basis lead: ${turn.deal.join(", ")}`, !lacking(turn.deal, said).length, said));
    out.push(h.pass("row", "The current account isn't repeated under the recent proposals", !(await page.locator(".psx-recent a", { hasText: turn.customer }).count())));
    out.push(h.pass("scope", "The new look is on the Commercial workspace only", !(await outside(page))));
    out.push(await wide(h, page));
    await h.shot(s, `${name}-home`, false);
    return out;
  },

  async review(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await page.getByRole("link", { name: "Review and send" }).click();
    out.push(h.pass("look", "Proposal review has the desktop look", (await until(() => look(page), (x) => x === "review")) === "review"));
    const send = page.getByRole("button", { name: "Send PDF" });
    await until(async () => String(await send.isEnabled()), (x) => x === "true", 60_000);
    out.push(h.pass("ready", "The finished PDF can be sent", await send.isEnabled(), await flat(page.getByRole("region", { name: "Quality review" }))));
    const quality = page.getByRole("region", { name: "Quality review" });
    out.push(h.pass("verdict", "One status says that it can go out, without a count next to it", /Ready to send/.test(await flat(quality)) && !/\d+ (?:of|\/) \d+/.test(await flat(quality)), await flat(quality)));
    await quality.getByRole("button", { name: /^What was checked/ }).click();
    await sleep(400);
    const facts = await flat(quality), m = /Your instructions (\d+) of (\d+)/.exec(facts);
    out.push(h.pass("matched", "Every instruction is matched, as the app counted it", !!m && m[1] === m[2] && Number(m[1]) > 3, facts));
    await quality.getByRole("button", { name: /^What was checked/ }).click();
    const job = await saved(h, page, memo), paper = page.getByRole("button", { name: /^Open page 1$/ }).locator("img");
    out.push(h.pass("paper", "The customer's real page is shown, sharp enough to read", (await paper.evaluate((i) => i.naturalWidth)) >= 1200));
    if (await page.getByRole("button", { name: "Next page" }).count()) {
      await page.getByRole("button", { name: "Next page" }).click();
      out.push(h.pass("pages", "The next page is one tap away", (await page.getByRole("button", { name: "Open page 2" }).count()) === 1));
      await page.getByRole("button", { name: "Show page 1" }).click();
    }
    await page.evaluate(() => scrollTo(0, 0));
    await h.shot(s, `${name}-review`, false);
    await page.getByRole("button", { name: "Customer preview" }).click();
    await sleep(700);
    const view = await flat(page.getByRole("dialog").last());
    out.push(h.pass("preview", "Customer preview shows only the pages", !PRIVATE.test(view), view));
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 8000 }).catch(() => {});
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByRole("button", { name: "Download PDF" }).click()]);
    const file = join(h.OUT, `${name}.pdf`);
    await d.saveAs(file);
    const pdf = await readPdf(file), one = (t) => t.replace(/\s+/g, " ").trim();
    out.push(h.pass("pdf", "The PDF is word for word the one from the chat", one(pdf.text) === one(memo.text), `${pdf.pages.length} pages`));
    out.push(h.pass("pdf_clean", "Nothing internal is in it", !PRIVATE.test(pdf.text), pdf.text.match(PRIVATE)?.[0] ?? ""));
    out.push(same(h, job, await saved(h, page, memo)));
    return out;
  },

  async profit(s, name, memo, turn, h) {
    const { page } = s, out = [], before = await saved(h, page, memo);
    await rail(page, "Profitability").click();
    const box = page.getByTestId("worksheet"), q = box.getByTestId("profit-question"), figs = box.getByTestId("profit-figures");
    await box.waitFor({ timeout: 15_000 });
    out.push(h.pass("look", "Profitability has the desktop look", (await until(() => look(page), (x) => x === "profit")) === "profit"));
    const first = await flat(figs);
    out.push(h.pass("withheld", "Profit is withheld until the costs are known, never shown as zero", /—/.test(first) && !/PROFIT \$/i.test(first), first));
    await h.shot(s, `${name}-questions`, false);
    const asked = await fillCosts(page, box, turn.costs);
    out.push(h.pass("questions", "Only the missing costs were asked", asked.length > 0 && asked.length <= 7, asked.join(" / ")));
    const text = await until(() => flat(box), (t) => !lacking(turn.shows, t).length);
    out.push(h.pass("figures", `The worksheet shows ${turn.shows.join(", ")}`, !lacking(turn.shows, text).length, `missing: ${lacking(turn.shows, text).join(", ") || "none"} · ${await flat(figs)}`));
    out.push(await wide(h, page));
    await page.evaluate(() => scrollTo(0, 0));
    await h.shot(s, `${name}-profitability`, false);
    out.push(same(h, before, await saved(h, page, memo)));
    return out;
  },

  async negotiate(s, name, memo, turn, h) {
    const { page } = s, out = [], before = await saved(h, page, memo), from = s.calls.length;
    await page.getByRole("button", { name: "Compare in Negotiation" }).click();
    const box = panel(page);
    await box.waitFor({ timeout: 15_000 });
    out.push(h.pass("look", "Negotiation has the desktop look", (await until(() => look(page), (x) => x === "negotiate")) === "negotiate"));
    await box.getByRole("tab", { name: "Message" }).click();
    await box.getByLabel("What did the customer write?").fill(turn.message);
    await box.getByRole("button", { name: "Compare the options" }).click();
    const got = await until(async () => ((await box.getByTestId("lead").isVisible().catch(() => false)) ? "compared" : (await box.getByRole("alert").first().isVisible().catch(() => false)) ? await flat(box.getByRole("alert").first()) : ""), Boolean, h.WAIT);
    if (got !== "compared") return [...out, h.pass("compared", `${h.ai} read the request`, false, got || "no answer in time")];
    out.push(h.pass("compared", `${h.ai} read the request`, true));
    // The page opens on what the customer asked for.
    let f = await figures(page);
    out.push(h.pass("asked", `What it would do: ${turn.asked.join(", ")}`, !lacking(turn.asked, f.text).length, `missing: ${lacking(turn.asked, f.text).join(", ") || "none"} · ${f.text.slice(0, 380)}`));
    out.push(h.pass("marks", `Every station is drawn: ${turn.marks.join(" and ")}`, f.marks.same === turn.marks[0] && f.marks.extra === turn.marks[1] && f.marks.all === turn.marks[0] + turn.marks[1], JSON.stringify(f.marks)));
    f.reply = await until(async () => (await figures(page)).reply, (t) => t.length > 40, h.WAIT);
    out.push(h.pass("reply", `${h.ai} wrote what to say, with the price as it is`, f.reply.includes(turn.price), f.reply));
    await sleep(400);
    await h.shot(s, `${name}-request`, false);
    // One tap holds the margin.
    await box.getByRole("button", { name: turn.hold }).click();
    f = await figures(page);
    const price = /Price per service (\$[\d,.]+)/.exec(f.text)?.[1] ?? "";
    out.push(h.pass("held", "One tap finds the price that keeps the margin", !lacking([...turn.kept, "Repriced"], f.text).length && Number(price.replace(/[$,]/g, "")) > Number(turn.price.replace(/[$,]/g, "")), `${price} · missing: ${lacking([...turn.kept, "Repriced"], f.text).join(", ") || "none"}`));
    const reply = await until(async () => (await figures(page)).reply, (t) => t.includes(price), h.WAIT);
    out.push(h.pass("reply_new", `${h.ai}'s reply names the new price`, reply.includes(price) && !PRIVATE.test(reply), reply));
    await sleep(400);
    await h.shot(s, `${name}-margin`, false);
    await box.getByRole("button", { name: /^Copy reply/ }).click();
    const copied = await page.evaluate(() => window.__copied ?? "");
    out.push(h.pass("copy", "Copy reply copies the words and nothing else", copied === (await figures(page)).reply, copied));
    out.push(await wide(h, page));
    await Promise.allSettled(s.pending);
    const sent = s.calls.slice(from).map((c) => c.sent ?? "").join("\n");
    out.push(h.pass("private", "No cost, margin or target went out", !/\$40\b|\$45\b|\bmargin of\b|50\.39|7,?256/.test(sent), sent.match(/.{0,30}(?:\$40\b|\$45\b|50\.39|7,?256).{0,30}/)?.[0] ?? ""));
    out.push(same(h, before, await saved(h, page, memo)));
    memo.negotiation = { price, text: f.text };
    return out;
  },

  /** Back, Forward and a refresh stay with the proposal. */
  async history(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await page.goBack();
    out.push(h.pass("back", "Back leads to the worksheet", (await until(() => look(page), (x) => x === "profit")) === "profit", await look(page)));
    await page.goForward();
    out.push(h.pass("forward", "Forward leads to the negotiation again", (await until(() => look(page), (x) => x === "negotiate")) === "negotiate", await look(page)));
    await page.reload();
    await h.settled(page);
    const price = await until(async () => /Price per service (\$[\d,.]+)/.exec(await flat(panel(page)))?.[1] ?? "", (x) => x === memo.negotiation.price);
    out.push(h.pass("reload", "After a refresh the same comparison is there", price === memo.negotiation.price && (await look(page)) === "negotiate", price));
    // Opened from the library the address has no step. Back still finds the way.
    await h.go(s, `proposal?id=${memo.job.id}`);
    const first = await until(() => look(page), Boolean);
    await rail(page, first === "review" ? "Profitability" : "Proposal review").click();
    await until(() => look(page), (x) => x && x !== first);
    await page.goBack();
    out.push(h.pass("back_plain", "Back also works in a proposal opened from the library", !!first && (await until(() => look(page), (x) => x === first)) === first, `${first} · ${await look(page)}`));
    for (const [link, at] of [["Proposal review", "review"], ["Operations handoff", "handoff"], ["Profitability", "profit"], ["Negotiation", "negotiate"]]) {
      await rail(page, link).click();
      out.push(h.pass(`rail_${at}`, `The navigation opens ${link}`, (await until(() => look(page), (x) => x === at)) === at && (await rail(page, link).getAttribute("aria-current")) === "page"));
    }
    return out;
  },

  /** The window gets narrower and wider again while something is being typed. */
  async resize(s, name, memo, turn, h) {
    const { page } = s, out = [], words = "Could you also look at the two dock doors";
    const typed = (label) => page.getByLabel(label).filter({ visible: true }).first();
    const both = async (id, what, field, expected) => {
      await page.setViewportSize(NARROW);
      await sleep(500);
      const [a, plain, focus] = [await field().inputValue(), await look(page), await field().evaluate((e) => e === document.activeElement)];
      if (focus) await page.keyboard.type("?");
      const more = await field().inputValue();
      await page.setViewportSize(WIDE);
      await sleep(500);
      const b = await field().inputValue();
      out.push(h.pass(id, `${what}: the words and the cursor stay when the window changes`, a === expected && plain === "" && focus && more === `${expected}?` && b === more && (await look(page)) !== "", `${a} | ${more} | ${b} | cursor ${focus}`));
    };
    const box = panel(page);
    await box.getByRole("button", { name: "Edit request" }).click();
    await typed("What did the customer write?").fill(words);
    await both("resize_negotiation", "Negotiation", () => typed("What did the customer write?"), words);
    await box.getByRole("button", { name: "Back", exact: true }).click();
    await rail(page, "Operations handoff").click();
    await typed("Another question for the branch").fill(words);
    await both("resize_handoff", "Operations handoff", () => typed("Another question for the branch"), words);
    await typed("Another question for the branch").fill("");
    await h.go(s, "");
    await typed("Describe the proposal you need").fill(words);
    await both("resize_dashboard", "Dashboard", () => typed("Describe the proposal you need"), words);
    await h.go(s, "intel");
    await page.locator('input[type="file"][multiple]').first().setInputFiles(join("scripts/live/pictures", turn.add));
    await page.getByText(turn.add).first().waitFor({ timeout: 20_000 });
    await typed("Ask Pest Intelligence").fill(words);
    await both("resize_research", "Pest Intelligence", () => typed("Ask Pest Intelligence"), words);
    out.push(h.pass("resize_file", "An attached picture stays as well", (await page.getByText(turn.add).count()) > 0));
    return out;
  },

  async handoff(s, name, memo, turn, h) {
    const { page } = s, out = [], before = await saved(h, page, memo);
    await h.go(s, `proposal?id=${memo.job.id}&step=7&view=handoff`);
    const box = panel(page), state = () => flat(box.getByTestId("handoff-state").locator("xpath=.."));
    await box.waitFor({ timeout: 20_000 });
    out.push(h.pass("look", "Operations handoff has the desktop look", (await until(() => look(page), (x) => x === "handoff")) === "handoff"));
    const text = await flat(box);
    out.push(h.pass("shows", `First visit, rotation and coverage: ${turn.shows.join(", ")}`, !lacking(turn.shows, text).length, `missing: ${lacking(turn.shows, text).join(", ") || "none"}`));
    out.push(h.pass("no_price", "No price, cost or negotiation is on it", !/\$|margin|profit/i.test(text), text.match(/.{0,30}(?:\$|margin|profit).{0,30}/i)?.[0] ?? ""));
    out.push(h.pass("preview", "Before the sale it is a preview", /Preview, not sold/i.test(await state()), await state()));
    await h.shot(s, `${name}-handoff`, false);
    await box.getByLabel("Who is the site contact, and how do we reach them?").fill(turn.contact);
    await box.getByRole("tab", { name: "Email" }).click();
    await until(() => box.getByLabel("Message").inputValue(), (t) => t.includes(turn.contact));
    await box.getByRole("button", { name: "Copy email" }).click();
    const email = await page.evaluate(() => window.__copied ?? "");
    out.push(h.pass("email", "The email for the branch has the answer and no price", email.includes(turn.contact) && !/\$/.test(email), email.slice(0, 300)));
    await box.getByRole("tab", { name: "Kickoff sheet" }).click();
    const sale = box.getByRole("button", { name: "Record sale" });
    await until(async () => String(await sale.isEnabled()), (x) => x === "true", 60_000);
    await sale.click();
    out.push(h.pass("sale_confirm", "Recording the sale needs a deliberate yes", await box.getByRole("button", { name: "Record sale" }).isDisabled()));
    await box.getByRole("checkbox").check();
    await box.getByRole("button", { name: "Record sale" }).click();
    out.push(h.pass("sold", "The sale is recorded", /sold/i.test(await until(state, (t) => /ready to release/i.test(t)))));
    await box.getByRole("button", { name: /^Release version/ }).click();
    await box.getByRole("button", { name: /^Release version/ }).click();
    out.push(h.pass("released", "The handoff is released", /Released/.test(await until(state, (t) => /^Released/.test(t))), await state()));
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), box.getByRole("button", { name: "Share the sheet" }).click()]);
    const file = join(h.OUT, `${name}-kickoff.pdf`);
    await d.saveAs(file);
    const pdf = await readPdf(file);
    out.push(h.pass("sheet", "The printed sheet has the coverage and no price", /80/.test(pdf.text) && !/\$/.test(pdf.text), pdf.text.slice(0, 200)));
    await box.getByRole("button", { name: "The sale was recorded by mistake" }).click();
    await box.getByRole("checkbox").check();
    await box.getByRole("button", { name: "Remove the record" }).click();
    out.push(h.pass("undone", "A sale recorded by mistake can be taken back", /Preview, not sold/i.test(await until(state, (t) => /Preview/i.test(t))), await state()));
    out.push(same(h, before, await saved(h, page, memo), ["sold"]));
    return out;
  },

  async research(s, name, memo, turn, h) {
    const { page } = s, out = [], before = await saved(h, page, memo), from = s.calls.length;
    // Opened from the proposal, it is linked to it. From the sidebar it wouldn't be.
    await h.go(s, `proposal?id=${memo.job.id}&step=7`);
    await page.getByRole("region", { name: "Quality review" }).getByRole("link", { name: "Open Pest Intelligence" }).click();
    out.push(h.pass("look", "Pest Intelligence has the desktop look", (await until(() => look(page), (x) => x === "research")) === "research"));
    const notes = page.getByRole("region", { name: "Field notes" }), said = await flat(notes);
    out.push(h.pass("notes", "The field notes keep what was seen apart from what is unknown", turn.observed.test(said.split(/Observed/i)[1]?.split(/Still unknown/i)[0] ?? "") && turn.reported.test(said.split(/Observed/i)[0]), said));
    await h.shot(s, `${name}-start`, false);
    await notes.getByRole("button", { name: "Ask about this" }).click();
    const box = page.getByLabel("Ask Pest Intelligence");
    out.push(h.pass("draft", "The notes go into the box, and nothing is sent by itself", turn.observed.test(await box.inputValue()) && s.calls.length === from, await box.inputValue()));
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const got = await intelAnswer(h, page, 0);
    out.push(...sound(h, got));
    if (got.fault) return out;
    await Promise.allSettled(s.pending);
    const sent = s.calls.slice(from).map((c) => c.sent ?? "").join("\n");
    out.push(h.pass("private", "Neither the price nor the customer's name went out", !new RegExp(`\\$600|${turn.customer}`, "i").test(sent), sent.slice(0, 200)));
    await sleep(700);
    await h.shot(s, `${name}-answer`, false);
    // The wording the AI suggests, or a sentence of the rep's own. It is shown with the place it goes to first.
    const words = page.getByRole("region", { name: "Proposal wording" }).getByLabel("Proposal wording");
    if (!(await words.inputValue())) await words.fill("A gap under a dock door is wide enough for a mouse.");
    const text = (await words.inputValue()).replace(/[“”"]/g, "'").slice(0, 40);
    await page.getByRole("button", { name: "Use in proposal" }).click();
    const see = page.getByRole("dialog", { name: "Use in proposal" }), goes = await until(() => flat(see), (t) => t.includes(turn.customer), 8000);
    out.push(h.pass("goes_to", "The words and the proposal they go to are shown first", goes.includes(turn.customer) && goes.includes(text), goes));
    await see.getByRole("button", { name: "Put it in the message box" }).click();
    const chat = page.getByLabel("Message the proposal engine"), put = await until(() => chat.inputValue(), (t) => t.includes(text));
    out.push(h.pass("use", "The wording waits in the box of the same proposal, marked as research, until it is sent", put.includes(text) && /not as something seen on site/.test(put) && page.url().includes(before.id), put));
    await chat.fill("");
    out.push(same(h, before, await saved(h, page, memo)));
    return out;
  },

  /** Residential never sees the new look. The other Commercial pages keep their layout and share the navigation. */
  async apart(s, name, memo, turn, h) {
    const { page } = s, out = [];
    const old = () => page.evaluate(() => ({ marked: !!document.querySelector("[data-psx-desktop]"), rail: document.querySelector("aside")?.getBoundingClientRect().width ?? 0, art: [...document.images].some((i) => /warehouse|healthcare|manufacturing/.test(i.src)) }));
    await h.go(s, "");
    await rail(page, "Residential").click();
    await page.waitForURL(/\/residential/);
    await sleep(700);
    let o = await old();
    out.push(h.pass("residential", "Residential has exactly the frame it had", !o.marked && o.rail === 232 && !o.art, JSON.stringify(o)));
    await h.shot(s, `${name}-residential`, false);
    await page.locator("aside").getByRole("link", { name: "Dashboard" }).click();
    out.push(h.pass("again", "The Dashboard has the desktop look again", (await until(() => look(page), (x) => x === "dashboard")) === "dashboard"));
    for (const [path, on] of [["library", "Library"], ["knowledge", "Knowledge"], ["settings", "Settings"], ["compose", ""], [`proposal?id=${memo.job.id}&step=5`, ""]]) {
      await h.go(s, path);
      await sleep(400);
      const p = await page.evaluate(() => ({ frame: document.querySelector(".psx-shell")?.getAttribute("data-psx-desktop") ?? "", inside: !!document.querySelector("[data-psx-desktop] main"), rail: document.querySelector("[data-psx-desktop=pages] > .psx-rail")?.getBoundingClientRect().width ?? 0, on: document.querySelector(".psx-rail [aria-current=page]")?.textContent.trim() ?? "", account: document.querySelector(".psx-active")?.textContent ?? "" }));
      out.push(h.pass(`plain_${path.split("?")[0]}`, `${path.split("?")[0]} keeps its layout and has the same navigation, with the active account`, !p.frame && !p.inside && p.rail === 232 && p.on === on && p.account === memo.job.customer.name, JSON.stringify(p)));
    }
    return out;
  },
};
/** A step that stopped halfway must not leave a narrow window behind. */
export const DESK = Object.fromEntries(Object.entries(steps).map(([name, run]) => [name, async (s, ...rest) => (await s.page.setViewportSize(WIDE), run(s, ...rest))]));
