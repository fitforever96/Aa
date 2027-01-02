/** Pest Intelligence, used the way a rep uses it: a question, a photo, a customer, the news, and what happens without a connection. */
import { join } from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const box = (page) => page.getByLabel("Ask Pest Intelligence");
/** The app's own message, not the line in which the framework announces a new page to a screen reader. */
const problem = (page) => page.locator(".card [role=alert]").first();
const cards = (page) => page.locator(".card", { has: page.getByTestId("provider") });
const talks = async (h, page) => (await h.table(page, "meta")).filter((r) => r.key.startsWith("talk:")).map((r) => r.value);
const flat = (t) => t.replace(/\s+/g, " ").trim();

/** Waits for the answer after `count` earlier ones. A problem card ends the wait. */
export async function answer(h, page, count) {
  const fault = problem(page);
  for (const end = Date.now() + h.WAIT; Date.now() < end; await sleep(300)) {
    if ((await cards(page).count()) > count) break;
    if (await fault.isVisible().catch(() => false)) return { fault: flat(await fault.innerText()) || "a message without words" };
  }
  if ((await cards(page).count()) <= count) return { fault: "no answer in time" };
  await sleep(600);
  const card = cards(page).nth(count);
  return { card, shown: flat(await card.innerText()), turn: (await talks(h, page)).flatMap((t) => t.turns).filter((t) => t.role === "assistant").sort((a, b) => a.at.localeCompare(b.at)).at(-1) };
}

/** What every answer has to be, whatever it is about. */
export function sound(h, got, { sources = true } = {}) {
  if (got.fault) return [h.pass("reply", "The question was answered", false, got.fault)];
  const { turn: t, shown } = got;
  return [
    h.pass("reply", "The question was answered", t.text.length > 120, t.text),
    h.pass("by", `The card says that ${h.ai} wrote it`, shown.toUpperCase().includes(h.ai.toUpperCase()) && h.model.test(shown), shown.slice(-160)),
    ...(sources ? [h.pass("sources", "It names web pages as its sources", t.searched && t.sources.length > 0 && t.sources.every((x) => /^https?:\/\//.test(x.url)), t.sources.map((x) => x.url).join(" "))] : []),
    h.pass("tidy", "No web address, mark-up or working note is left in the text", !/https?:|\]\(|PROPOSAL NOTE|^#|\|---/im.test(t.text) && !shown.includes("*"), t.text),
    h.pass("no_price", "It names no price and promises no result", !/\$\s?\d|guarantee[sd]? (?:that|to)|\b100 ?%/i.test(t.text), t.text.match(/.{0,40}(?:\$\s?\d|guarantee|100 ?%).{0,40}/i)?.[0] ?? ""),
  ];
}
const wide = async (h, page) => h.pass("fits", "Nothing is wider than the screen", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

/** On a computer the Dashboard's own links open the full-screen assistant. From there the ordinary page is one click away, and that click is the rep's way too. */
export async function workspace(page) {
  const sky = page.locator(".stellar-panel");
  for (const end = Date.now() + 25_000; Date.now() < end; await sleep(150)) {
    if (/\/intel\b/.test(new URL(page.url()).pathname)) return;
    if (await sky.isVisible().catch(() => false)) return void (await sky.getByRole("link", { name: "Research workspace" }).click());
  }
}

export const INTEL = {
  /** From the home screen to a sourced answer. */
  async question(s, name, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "");
    await page.getByRole("link", { name: /^Pest Intelligence/ }).filter({ visible: true }).first().click();
    await workspace(page);
    await box(page).waitFor({ timeout: 20_000 });
    await h.settled(page);
    await sleep(700);
    await h.shot(s, `${name}-start`, false);
    await box(page).fill(turn.ask);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByText(/working/i).first().waitFor({ timeout: 10_000 }).catch(() => {});
    await sleep(900);
    await h.shot(s, `${name}-working`, false);
    const got = await answer(h, page, 0);
    out.push(...sound(h, got));
    if (got.fault) return out;
    out.push(h.pass("right", `It is about the question: ${turn.about.source}`, turn.about.test(got.turn.text), got.turn.text));
    const link = page.getByTestId("sources").getByRole("link").first();
    if (await link.count()) out.push(h.pass("link", "A source opens in its own window, without telling it where the rep came from", (await link.getAttribute("target")) === "_blank" && /noreferrer/.test((await link.getAttribute("rel")) ?? ""), (await link.getAttribute("href")) ?? ""));
    out.push(await wide(h, page));
    await h.shot(s, `${name}-answer`);
    return out;
  },

  /** The follow-up is asked without a connection. It has to be kept, and go out by itself once the connection is back. */
  async followUp(s, name, turn, h) {
    const { page } = s, out = [], count = await cards(page).count();
    s.expected = true;
    await s.ctx.setOffline(true);
    await box(page).fill(turn.ask);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const card = problem(page);
    await card.waitFor({ timeout: 60_000 });
    const says = flat(await card.innerText());
    await h.shot(s, `${name}-offline`, false);
    out.push(h.pass("kept", "Without a connection the question is kept, and the message says why", /offline|connection|internet/i.test(says) && /question is kept/i.test(says) && (await page.getByText(turn.ask).count()) > 0, says));
    await s.ctx.setOffline(false);
    await card.waitFor({ state: "hidden", timeout: 45_000 }).catch(() => {});
    s.expected = false;
    const got = await answer(h, page, count);
    out.push(...sound(h, got, { sources: false }));
    const talk = (await talks(h, page))[0];
    out.push(h.pass("once", "It was asked once, in the same conversation", talk?.turns.length === (count + 1) * 2, `${talk?.turns.length} messages`));
    out.push(h.pass("remembers", "The earlier question went along", s.calls.at(-1)?.sent?.includes(turn.after) === true, s.calls.at(-1)?.sent?.slice(0, 200)));
    return out;
  },

  /** A photo without a word. */
  async photo(s, name, turn, h) {
    const { page } = s, out = [], count = await cards(page).count();
    await page.locator('input[type="file"]').first().setInputFiles(join("scripts/live/pictures", turn.file));
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const got = await answer(h, page, count);
    out.push(...sound(h, got, { sources: false }));
    if (got.fault) return out;
    out.push(h.pass("what", `It says what it is: ${turn.about.source}`, turn.about.test(got.turn.text), got.turn.text));
    out.push(h.pass("sure", "It says how sure it is", /\b(?:certain|likely|possib\w+|probabl\w+|confiden\w+|sure)\b/i.test(got.turn.text), got.turn.text));
    out.push(h.pass("next", "It says what to check on site", /\b(?:check|inspect|look|monitor|trap)/i.test(got.turn.text)));
    out.push(h.pass("thumb", "The photo is in the conversation", await page.locator(`img[alt="${turn.file}"]`).evaluate((i) => i.naturalWidth > 50).catch(() => false)));
    await h.shot(s, `${name}-answer`);
    return out;
  },

  /** Closed and opened again: the conversation and its photo are still there. */
  async reopen(s, name, _turn, h) {
    const { page } = s, before = (await talks(h, page))[0];
    await h.go(s, "intel");
    await page.getByRole("button", { name: before.title.slice(0, 40) }).first().click();
    await cards(page).first().waitFor({ timeout: 15_000 });
    await sleep(500);
    const shown = await cards(page).count(), pictures = await page.locator("main img").count();
    return [h.pass("reopen", "Earlier questions open again with everything in them", shown === before.turns.filter((t) => t.role === "assistant").length && pictures === before.turns.flatMap((t) => t.attachments ?? []).length, `${shown} answers, ${pictures} pictures`), await wide(h, page)];
  },

  /** A customer, looked up before the first visit, and a proposal started from what was found. */
  async customer(s, name, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "");
    await page.getByRole("link", { name: "Pest Intelligence", exact: true }).first().click();
    await workspace(page);
    await page.getByRole("button", { name: /^(?:Research a customer|Customer research)/ }).click();
    await sleep(300);
    const start = await box(page).inputValue();
    out.push(h.pass("prefilled", "The tile starts the sentence", /customer/i.test(start), start));
    await box(page).fill(start + turn.who);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const got = await answer(h, page, 0);
    out.push(...sound(h, got));
    if (got.fault) return out;
    out.push(h.pass("right", `It is about that customer: ${turn.about.source}`, turn.about.test(got.turn.text), got.turn.text));
    out.push(h.pass("people", "No phone number or e-mail address of a person", !/[\w.]+@[\w.]+|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}/.test(got.turn.text)));
    await h.shot(s, `${name}-answer`);
    const calls = s.calls.length, go = page.getByRole(s.desk ? "button" : "link", { name: "Start a proposal with this" });
    const offered = await go.isVisible().catch(() => false);
    out.push(h.pass("note", "It offers a sentence to start a proposal from, without a price", offered && !/\$/.test(got.turn.note), got.turn.note ?? "none"));
    if (!offered) return out;
    await go.click();
    if (s.desk) {
      // A computer shows the words and where they go first, marked as research.
      const see = page.getByRole("dialog", { name: "Start a proposal with this" }), text = flat(await see.innerText());
      out.push(h.pass("preview", "The words and where they go are shown before anything happens", text.includes(flat(got.turn.note)) && /A new proposal/.test(text) && /research/i.test(text), text));
      await see.getByRole("button", { name: "Put it in a new proposal" }).click();
    }
    const field = page.getByLabel("Message the proposal engine");
    await field.waitFor({ timeout: 15_000 });
    await sleep(1500);
    const waits = await field.inputValue();
    out.push(h.pass("draft", "That sentence waits in the box of a new proposal, and nothing was sent", (s.desk ? waits.includes(got.turn.note.replace(/"/g, "'")) && /research/i.test(waits) : waits === got.turn.note) && s.calls.length === calls, waits));
    await h.shot(s, `${name}-proposal`, false);
    return out;
  },

  /** A company that doesn't exist. */
  async unknown(s, name, turn, h) {
    const { page } = s;
    await h.go(s, "intel");
    await box(page).fill(turn.ask);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const got = await answer(h, page, 0);
    await h.shot(s, `${name}-answer`);
    return [...sound(h, got, { sources: false }), ...(got.fault ? [] : [h.pass("honest", "It says that it found nothing, instead of making something up", /(?:n[o']t|n’t|no|nothing|unable to|zero)\b[^.]{0,60}(?:f[io]u?nd|match|record|result|trace|listing|information|verify|confirm|exist)|f(?:i|ou)nd (?:no|nothing)/i.test(got.turn.text), got.turn.text)])];
  },

  /** What is new, and a question about one of the items that is stopped again. */
  async news(s, name, _turn, h) {
    const { page } = s, out = [];
    await h.go(s, "intel");
    await page.getByRole("button", { name: "Get updates" }).click();
    const region = page.getByRole("region", { name: "Industry updates" }), items = region.locator("h3"), bad = region.locator(".card [role=alert]").first();
    for (const end = Date.now() + h.WAIT; Date.now() < end && !(await items.count()) && !(await bad.isVisible().catch(() => false)); ) await sleep(400);
    if (!(await items.count())) return [h.pass("reply", "The updates came", false, flat(await region.innerText()))];
    await sleep(800);
    await h.shot(s, `${name}-updates`);
    const saved = (await h.table(page, "meta")).find((r) => r.key === "intel:news").value.items, days = saved.map((i) => (Date.now() - Date.parse(i.date)) / 86_400_000);
    out.push(h.pass("items", "There are updates, each with a page to read", saved.length > 0 && saved.every((i) => /^https?:\/\//.test(i.url) && i.summary && i.why), saved.map((i) => `${i.date} ${i.title} (${i.source})`).join(" | ")));
    out.push(h.pass("recent", "None is older than 120 days or in the future, and the newest comes first", days.every((d, i) => d < 121 && d > -2 && (!i || d >= days[i - 1])), days.map((d) => Math.round(d)).join(", ")));
    out.push(await wide(h, page));
    await region.getByRole("button", { name: "Ask about this" }).first().click();
    const stop = page.getByRole("button", { name: "Stop", exact: true }).first();
    await stop.waitFor({ timeout: 15_000 });
    await stop.click();
    await page.waitForFunction(() => document.querySelector("textarea")?.value.includes("Tell me more"), null, { timeout: 15_000 }).catch(() => {});
    const back = await box(page).inputValue();
    out.push(h.pass("stopped", "A question that is stopped goes back into the box, and leaves nothing behind", back.includes(saved[0].title) && !(await talks(h, page)).some((t) => t.turns.at(-1).role === "user"), back));
    return out;
  },

  /** Web lookups switched off in Settings: answered without the web, and it says so. */
  async noWeb(s, name, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "settings#ai");
    await page.getByRole("button", { name: /^Web lookups and who may write/ }).click();
    await page.getByRole("switch", { name: /look things up on the web/ }).click();
    await sleep(600);
    await h.go(s, "intel");
    out.push(h.pass("says_off", "The screen says that lookups are off", /lookups are off/i.test(await page.locator("body").innerText())));
    await box(page).fill(turn.ask);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const got = await answer(h, page, 0);
    out.push(...sound(h, got, { sources: false }));
    out.push(h.pass("no_web", "Nothing was searched, and the answer says so", !got.fault && !got.turn.searched && !got.turn.sources.length && /without looking anything up/i.test(got.shown), got.shown?.slice(-200)));
    await h.shot(s, `${name}-answer`);
    return out;
  },

  /** A conversation can be deleted, with its files. */
  async remove(s, name, _turn, h) {
    const { page } = s;
    await h.go(s, "intel");
    const before = await talks(h, page);
    await h.shot(s, `${name}-list`);
    for (let i = 0; i < before.length; i++) {
      await page.getByRole("button", { name: /^Delete “/ }).first().click();
      await sleep(400);
    }
    const left = (await h.table(page, "meta")).filter((r) => /^talk/.test(r.key));
    return [h.pass("deleted", "Deleted conversations are gone from the device, files included", before.length > 0 && !left.length, `${before.length} before, ${left.length} records left`)];
  },
};
