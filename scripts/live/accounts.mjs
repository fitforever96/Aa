/**
 * Two made-up accounts on one computer: a rotating route that is compared by its meaning, research that
 * belongs to nobody until it is linked, the margin first, a discount that costs coverage, the handoff in
 * the order of the work, and a live check that never shows up among the proposals.
 */
import { changedFacts, factsOf } from "./checks.mjs";
import { rewritten } from "./deal.mjs";
import { DESK, fillCosts, flat, lacking, look, panel, PRIVATE, rail, same, saved, until, wide } from "./desk.mjs";
import { answer as intelAnswer, sound, workspace } from "./intel.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const region = (page, name) => page.getByRole("region", { name, exact: true });
const box = (page) => page.getByLabel("Ask Pest Intelligence");
const bar = (page) => page.locator(".psx-linkbar").first();
/** The account the navigation leads to. */
const active = async (page) => (await page.locator(".psx-active").first().innerText({ timeout: 10_000 }).catch(() => "")).trim();
const search = (page) => new URL(page.url()).search;
const jobs = (h, page) => h.table(page, "proposals");
const talks = async (h, page) => (await h.table(page, "meta")).filter((r) => r.key.startsWith("talk:")).map((r) => r.value).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
/** Everything that went out since a moment, with the rules and the settings around the words. */
const sentSince = async (s, from) => (await Promise.allSettled(s.pending), s.calls.slice(from).filter((c) => c.sent != null));
const verdict = (page) => region(page, "Quality review");
const ready = (page, ms = 90_000) => until(() => flat(verdict(page)), (t) => /Ready to send|to fix before this can go out|couldn’t be made/.test(t), ms);
/** What could only come from one account: its name, its place and its price. */
const own = (job) => [job.customer.name, job.property?.address?.city].filter(Boolean);
const leak = (calls, list) => calls.flatMap((c) => list.filter((x) => (x instanceof RegExp ? x.test(c.raw ?? c.sent) : (c.raw ?? c.sent).includes(x)))).map(String);

/** Writes sentences into the first paragraph by hand, the way a rep corrects a document. */
async function type(page, ...lines) {
  await page.getByRole("button", { name: "Rewrite or lock a section" }).click();
  const sheet = page.getByRole("dialog", { name: "Sections" }), rows = sheet.getByRole("listitem");
  await rows.first().waitFor({ timeout: 15_000 });
  const at = await rows.evaluateAll((all) => all.findIndex((r) => /^paragraph/i.test(r.innerText.trim())));
  const row = rows.nth(Math.max(0, at));
  // A section that was open the last time still is.
  const head = row.locator("button[aria-expanded]").first();
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  await sleep(500);
  const field = row.locator("label textarea").first();
  await field.fill(`${(await field.inputValue()).trim()} ${lines.join(" ")}`);
  await row.getByRole("button", { name: "Save wording" }).click();
  await sleep(900);
  await sheet.getByRole("button", { name: "Close" }).first().click();
  await sheet.waitFor({ state: "hidden" });
}

/** Writes down everything the status says from now on, in its order. The page does it itself, so a short moment isn't missed. */
const listen = (page) =>
  page.evaluate(() => {
    window.__verdicts = [];
    const look = () => {
      const t = document.querySelector("#psx-review-status .psx-title")?.textContent?.trim();
      if (t && window.__verdicts.at(-1) !== t) window.__verdicts.push(t);
    };
    look();
    window.__listen?.disconnect();
    (window.__listen = new MutationObserver(look)).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
const heard = (page) => page.evaluate(() => window.__verdicts);

/** Opens a proposal from the library, by its own address. */
async function fromLibrary(s, h, job) {
  const { page } = s;
  await h.go(s, "library");
  await page.locator(`a[href*="id=${job.id}"]`).first().click();
  await until(() => look(page), (x) => x === "review" || x === "profit", 20_000);
  return active(page);
}
async function researchOf(s, h, job) {
  const { page } = s;
  await h.go(s, `proposal?id=${job.id}&step=7`);
  await until(() => look(page), (x) => x === "review");
  await verdict(page).getByRole("link", { name: "Open Pest Intelligence" }).click();
  await until(() => look(page), (x) => x === "research");
  await until(() => flat(bar(page)), (t) => /Linked to/.test(t), 10_000);
}
/** The picture of a second tab, taken again and again while something happens in the first. */
async function watch(tab, h, until_) {
  const seen = new Set(), stored = new Set();
  // Also looked at once more after the end: a check that is refused at once is over before the first round.
  for (let end = Date.now() + h.WAIT * 2, over = false; !over; await sleep(over ? 0 : 250)) {
    over = Date.now() >= end || (await until_());
    seen.add(await tab.evaluate(() => [document.querySelector(".psx-active")?.textContent, document.querySelector(".psx-account")?.textContent, ...[...document.querySelectorAll(".psx-recent a b:first-child")].map((x) => x.textContent), document.querySelector("[data-testid=counts]")?.textContent].map((x) => (x ?? "").trim()).join(" | ")).catch(() => "closed"));
    stored.add((await jobs(h, tab)).map((p) => `${p.id} ${p.customer.name}`).sort().join(", "));
  }
  return { seen: [...seen], stored: [...stored] };
}
const leftovers = (page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => /check/.test(n)));

const steps = {
  /** Nobody has a proposal yet, and research works all the same. Then the rotating route, exactly as it was asked for. */
  async draft(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "intel?proposal=pro_not_on_this_device");
    const said = await until(async () => `${await flat(bar(page))} at${search(page)}`, (t) => /no longer on this device.* at$/.test(t), 10_000);
    out.push(h.pass("missing_link", "A proposal that isn't there leaves the research unlinked, and nothing takes its place", /no longer on this device\. It isn’t linked to any other/.test(said) && search(page) === "" && !(await region(page, "Field notes").count()), `${said} ${search(page)}`));
    await bar(page).getByRole("button", { name: "Link proposal" }).click();
    const none = await until(() => flat(page.getByRole("dialog", { name: "Link a proposal" })), (t) => /There is no proposal/.test(t), 8000);
    out.push(h.pass("zero", "Without a proposal the list says so, and the question box is there", /There is no proposal on this device yet/.test(none) && (await box(page).isVisible()), none));
    await page.keyboard.press("Escape");
    return [...out, ...(await DESK.start(s, name, memo, turn, h))];
  },

  /** A correct monthly sentence passes. Three wrong ones are stopped, named and fixed one by one. */
  async controls(s, name, memo, turn, h) {
    const { page } = s, out = [];
    memo.first ??= memo.job;
    await h.go(s, `compose?id=${memo.job.id}`);
    let t = await ready(page);
    out.push(h.pass("before", "The document is ready before anything is typed", /Ready to send/.test(t), t));
    const before = await saved(h, page, memo);
    await type(page, turn.right);
    await until(() => flat(verdict(page)), (x) => /Checking/.test(x), 8000);
    t = await ready(page);
    out.push(h.pass("right", `“${turn.right}” is not mistaken for monthly service`, /Ready to send/.test(t) && (await page.getByRole("button", { name: "Download PDF" }).isEnabled()), t));
    await listen(page);
    await type(page, ...turn.wrong.map((w) => w[0]));
    t = await ready(page);
    const all = await heard(page), from = all.findIndex((x) => /^Checking the finished PDF/.test(x));
    out.push(h.pass("checking", "From the change on there is one status: it says that it is checking, and never “ready” again before that is done", from >= 0 && !all.slice(from).some((x) => /^Ready/.test(x)) && /things to fix/.test(all.at(-1)) && !all.some((x) => /\d+ of \d+/.test(x)), all.join(" → ")));
    out.push(h.pass("stopped", `${turn.wrong.length} wrong sentences hold the PDF`, t.includes(`${turn.wrong.length} things to fix before this can go out`) && (await page.getByRole("button", { name: "Send PDF" }).isDisabled()) && (await page.getByRole("button", { name: "Download PDF" }).isDisabled()), t));
    for (const [words, title, should] of turn.wrong) {
      const item = await flat(verdict(page).getByRole("listitem").filter({ hasText: words }).first()).catch(() => "");
      out.push(h.pass("named", `“${words}”: ${title}, with what it should say and a Fix`, item.includes(title) && should.test(item.split("Should say")[1] ?? "") && / Fix /.test(`${item} `), item || "not listed"));
    }
    await verdict(page).scrollIntoViewIfNeeded().catch(() => {});
    await h.shot(s, `${name}-stopped`);
    for (let i = turn.wrong.length; i; i--) {
      await verdict(page).getByRole("button", { name: "Fix", exact: true }).first().click();
      const next = i > 1 ? new RegExp(`${i - 1} things? to fix`) : /Ready to send/;
      t = await until(() => flat(verdict(page)), (x) => next.test(x), 90_000);
      out.push(h.pass("fixed", i > 1 ? `After a Fix ${i - 1} ${i === 2 ? "is" : "are"} left` : "After the last Fix it is ready again", next.test(t), t));
    }
    const moved = changedFacts(factsOf(before), factsOf(await saved(h, page, memo)));
    out.push(h.pass("quote_kept", "Neither the wrong words nor the fixes touched the quote", !moved.length, moved.join("; ")));
    // There is exactly one proposal now, and the sidebar still doesn't pick it.
    await rail(page, "Pest Intelligence").click();
    await until(() => look(page), (x) => x === "research");
    out.push(h.pass("one", "With one proposal on the device, research from the sidebar is independent", /Independent research/.test(await flat(bar(page))) && search(page) === "" && !(await region(page, "Field notes").count()), await flat(bar(page))));
    await h.go(s, `compose?id=${memo.job.id}`);
    return out;
  },

  /** A second account with two schedules and a job that is done once. */
  async second(s, name, memo, turn, h) {
    const { page } = s;
    memo.first ??= memo.job;
    const out = await DESK.start(s, name, memo, turn, h);
    memo.second = memo.job;
    if (memo.second?.id === memo.first.id) return [...out, h.pass("apart", "It is a proposal of its own", false)];
    return [...out, h.pass("active", "The new account is the active one", (await active(page)) === memo.second.customer.name, await active(page))];
  },

  /** Research from the sidebar, the dashboard and New question belongs to no account. */
  async independent(s, name, memo, turn, h) {
    const { page } = s, out = [];
    memo.job = memo.first;
    const [a, b] = [memo.first, memo.second];
    out.push(h.pass("opened", "Opening the first account again makes it the active one", (await fromLibrary(s, h, a)) === a.customer.name, await active(page)));
    const before = await saved(h, page, memo);
    const alone = async (id, how) => {
      await until(() => look(page), (x) => x === "research");
      // The address follows a moment after the page.
      await until(async () => `at${search(page)}`, (x) => x === "at", 6000);
      await until(() => flat(bar(page)), Boolean, 10_000);
      const state = { bar: await flat(bar(page)), at: search(page), notes: await region(page, "Field notes").count(), typed: await box(page).inputValue(), box: await box(page).isVisible(), kinds: await page.getByRole("group", { name: "What to ask" }).getByRole("button").allInnerTexts(), files: await page.locator(".psx-askbox img, .psx-askbox [aria-label^='Remove']").count(), rail: await active(page), body: await flat(page.locator("main").first()) };
      const right = /Independent research/.test(state.bar) && state.at === "" && !state.notes && !state.typed && state.box && state.kinds.length === 3 && !state.files && state.rail === a.customer.name && !own(a).concat(own(b)).some((x) => state.body.includes(x)) && /Industry updates/i.test(state.body);
      out.push(h.pass(id, `${how}: a question of its own, with all three kinds and the updates, and the active account stays`, right, JSON.stringify({ ...state, body: own(a).concat(own(b)).filter((x) => state.body.includes(x)) })));
    };
    await rail(page, "Pest Intelligence").click();
    await workspace(page);
    await alone("sidebar", "From the sidebar");
    await h.shot(s, `${name}-start`, false);
    await h.go(s, "");
    await region(page, "Current account").waitFor({ timeout: 15_000 });
    await page.getByRole("link", { name: "Ask Pest Intelligence" }).click();
    await workspace(page);
    await alone("dashboard", "From the Dashboard");
    const from = s.calls.length;
    await box(page).fill(turn.ask);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const got = await intelAnswer(h, page, 0);
    out.push(...sound(h, got));
    if (got.fault) return out;
    const sent = await sentSince(s, from), secret = [...own(a), ...own(b), /\$\s?(?:600|140|230)\b/, a.id, b.id];
    out.push(h.pass("private", "The whole request names neither account, no place and no price", sent.length > 0 && !leak(sent, secret).length, leak(sent, secret).join(", ") || `${sent.length} requests read from end to end`));
    memo.alone = got.turn.text;
    // Marked words are shown with the place they go to, and nothing happens before the yes.
    const marked = await page.evaluate(() => { const p = document.querySelector("[data-answer] p, [data-answer] li") ?? document.querySelector("[data-answer]"), r = document.createRange(); r.selectNodeContents(p); const g = getSelection(); g.removeAllRanges(); g.addRange(r); return g.toString().replace(/\s+/g, " ").trim(); });
    const wording = region(page, "Proposal wording");
    await wording.getByRole("button", { name: "Use the marked words" }).click({ timeout: 8000 }).catch(() => {});
    out.push(h.pass("marked", "Words marked in the answer can be used", (await wording.getByLabel("Proposal wording").inputValue()) === marked, `${marked.slice(0, 80)} | ${(await wording.getByLabel("Proposal wording").inputValue()).slice(0, 80)}`));
    await wording.getByRole("button", { name: "Use in proposal" }).click();
    await page.getByRole("dialog", { name: "Use in which proposal?" }).getByRole("button", { name: new RegExp(b.customer.name) }).click();
    const see = page.getByRole("dialog", { name: "Use in proposal" }), shown = await until(() => flat(see), (t) => t.includes(b.customer.name), 8000);
    out.push(h.pass("preview", "The words and the proposal they go to are shown first, as a suggestion", shown.includes(b.customer.name) && shown.includes(marked.replace(/[“”"]/g, "'").slice(0, 60)) && /research suggestion, not as something seen on site/.test(shown), shown));
    await h.shot(s, `${name}-preview`, false);
    await see.getByRole("button", { name: "Cancel" }).click();
    // A new question starts empty again.
    await page.getByRole("button", { name: "New question" }).click();
    await alone("again", "New question");
    out.push(same(h, before, await saved(h, page, memo)));
    return out;
  },

  /** From one account to the other and back. Nothing that was said for one goes out for the other. */
  async linked(s, name, memo, turn, h) {
    const { page } = s, out = [];
    memo.job = memo.first;
    const [a, b] = [memo.first, memo.second], before = await saved(h, page, memo);
    const askAs = async (job, other, words, id, before) => {
      const from = s.calls.length;
      out.push(h.pass(`${id}_exact`, `Opened from ${job.customer.name}, it is linked to exactly that proposal`, search(page) === `?proposal=${job.id}` && (await flat(bar(page))).includes(`Linked to ${job.customer.name}`) && (await flat(region(page, "Field notes"))).includes(job.customer.name), `${search(page)} ${await flat(bar(page))}`));
      out.push(h.pass(`${id}_empty`, "The question starts without earlier messages, words or files", !(await page.locator("[data-answer]").count()) && !(await box(page).inputValue()), await box(page).inputValue()));
      if (words) await box(page).fill(words);
      else {
        await region(page, "Field notes").getByRole("button", { name: "Ask about this" }).click();
        out.push(h.pass(`${id}_draft`, "The field notes go into the box, and nothing is sent by itself", turn.note.test(await box(page).inputValue()) && s.calls.length === from, await box(page).inputValue()));
      }
      const asked = await box(page).inputValue();
      await page.getByRole("button", { name: "Send", exact: true }).click();
      const got = await intelAnswer(h, page, 0);
      out.push(...sound(h, got, { sources: false }));
      if (got.fault) return null;
      const sent = await sentSince(s, from), secret = [...own(job), ...own(other), /\$\s?(?:600|140|230)\b/, a.id, b.id, ...before.map((x) => x.replace(/\s+/g, " ").slice(0, 50))];
      const raw = sent.map((c) => ({ raw: (c.raw ?? c.sent).replace(/\\n|\s+/g, " ") }));
      out.push(h.pass(`${id}_private`, `The whole request holds the question and nothing of ${other.customer.name}, of the other conversations or of the quote`, sent.length > 0 && !leak(raw, secret).length && sent[0].sent.includes(asked.slice(0, 40)), leak(raw, secret).join(", ") || `${sent.length} requests read from end to end`));
      const talk = (await talks(h, page))[0];
      out.push(h.pass(`${id}_kept`, "The conversation is kept with that proposal's exact ID", talk?.proposalId === job.id && talk.turns.length === 2, `${talk?.proposalId} ${talk?.turns.length}`));
      return { asked, text: got.turn.text, talk };
    };
    const earlier = [memo.alone].filter(Boolean);
    await researchOf(s, h, a);
    const one = await askAs(a, b, null, "first", earlier);
    if (!one) return out;
    await h.shot(s, `${name}-first`, false);
    // What was found goes to the message box of that proposal, marked as research. Nothing is sent.
    const wording = region(page, "Proposal wording"), calls = s.calls.length;
    await wording.getByLabel("Proposal wording").fill(turn.found);
    await wording.getByRole("button", { name: "Use in proposal" }).click();
    const see = page.getByRole("dialog", { name: "Use in proposal" });
    const goes = await until(() => flat(see), (t) => t.includes(a.customer.name), 8000);
    out.push(h.pass("goes_to", "It goes to the linked proposal, and says so first", goes.includes(a.customer.name), goes));
    await see.getByRole("button", { name: "Put it in the message box" }).click();
    const chat = page.getByLabel("Message the proposal engine");
    const put = await until(() => chat.inputValue(), (t) => t.includes(turn.found.slice(0, 30)));
    out.push(h.pass("use", "The words wait in the box of that proposal, marked as a suggestion, and nothing was sent", put.includes(turn.found) && /not as something seen on site/.test(put) && page.url().includes(a.id) && s.calls.length === calls, put));
    await chat.fill("");
    // The other account.
    await researchOf(s, h, b);
    const two = await askAs(b, a, turn.other, "second", [...earlier, one.asked, one.text]);
    if (!two) return out;
    // And back to the first one.
    await researchOf(s, h, a);
    out.push(h.pass("back_empty", "Back at the first account the new question is empty, and its conversation is under Earlier questions", !(await page.locator("[data-answer]").count()) && (await region(page, "Earlier questions").getByRole("button", { name: new RegExp(one.talk.title.slice(0, 24).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).count()) > 0));
    await bar(page).getByRole("button", { name: "Unlink" }).click();
    await until(async () => `${await flat(bar(page))} at${search(page)}`, (t) => /Independent.* at$/.test(t));
    out.push(h.pass("unlink", "Unlink makes it independent again", search(page) === "" && !(await region(page, "Field notes").count()), await flat(bar(page))));
    await bar(page).getByRole("button", { name: "Link proposal" }).click();
    await page.getByRole("dialog").getByRole("button", { name: new RegExp(b.customer.name) }).first().click();
    await until(async () => `${await flat(bar(page))} at${search(page)}`, (t) => /Linked to.* at\?/.test(t));
    out.push(h.pass("link", "Link proposal links the one that was chosen, and the active account stays", search(page) === `?proposal=${b.id}` && (await active(page)) === a.customer.name, `${search(page)} ${await active(page)}`));
    await bar(page).getByRole("link", { name: "Back to proposal" }).click();
    await until(() => look(page), (x) => x === "review");
    out.push(h.pass("return", "Back to proposal opens exactly that proposal", new URL(page.url()).searchParams.get("id") === b.id, page.url()));
    out.push(same(h, before, await saved(h, page, memo)));
    return out;
  },

  /** Two proposals with one name, Back, a refresh, a deletion and a second tab. No AI is needed for any of it. */
  async drafts(s, name, memo, turn, h) {
    const { page } = s, out = [], [a, b] = [memo.first, memo.second];
    memo.job = a;
    // A copy with the same name, started at another moment.
    const twin = `pro_twin_${Date.now()}`;
    await page.evaluate(([from, id]) => new Promise((ok, no) => { const r = indexedDB.open("orkin-proposal-studio"); r.onsuccess = () => { const t = r.result.transaction("proposals", "readwrite"), st = t.objectStore("proposals"), g = st.get(from); g.onsuccess = () => st.put({ ...g.result, id, createdAt: new Date(Date.now() - 86_400_000).toISOString(), updatedAt: new Date().toISOString(), chat: [] }); t.oncomplete = () => (r.result.close(), ok()); t.onerror = () => no(t.error); }; }), [a.id, twin]);
    await h.go(s, `intel?proposal=${a.id}`);
    const line = await until(() => flat(bar(page)), (t) => /started/.test(t), 10_000);
    out.push(h.pass("same_name", "With two proposals of one name it says which one is linked", /Linked to .*\(.*started .*\)/.test(line) && search(page) === `?proposal=${a.id}`, line));
    await box(page).fill(turn.typed);
    await sleep(500);
    // A second tab with the other account.
    const tab = await s.ctx.newPage();
    await tab.goto(page.url().replace(a.id, b.id), { waitUntil: "load" });
    await until(() => flat(bar(tab)), (t) => /Linked to/.test(t), 20_000);
    out.push(h.pass("tabs", "A second tab has its own account and an empty box", (await flat(bar(tab))).includes(b.customer.name) && !(await box(tab).inputValue()), `${await flat(bar(tab))} | ${await box(tab).inputValue()}`));
    await box(tab).fill("Typed in the second tab");
    await page.reload();
    await h.settled(page);
    await until(() => box(page).inputValue(), Boolean, 10_000);
    out.push(h.pass("refresh", "After a refresh the first tab has the same account and the words that weren't sent", search(page) === `?proposal=${a.id}` && (await box(page).inputValue()) === turn.typed && (await flat(bar(page))).includes(a.customer.name), `${search(page)} ${await box(page).inputValue()}`));
    // Change to the twin: the words stay with the account they were typed for.
    await bar(page).getByRole("button", { name: "Change" }).click();
    const list = page.getByRole("dialog").getByRole("button", { name: new RegExp(a.customer.name) }), lines = await until(() => list.allInnerTexts(), (x) => x.length > 1, 8000);
    out.push(h.pass("tell_apart", "The list tells the two apart", lines.length === 2 && lines.every((x) => /Started /.test(x)) && new Set(lines).size === 2, lines.join(" || ")));
    await page.getByRole("dialog").getByRole("button").filter({ hasText: a.customer.name }).filter({ hasText: new RegExp(new Date(Date.now() - 86_400_000).toLocaleString("en-US", { month: "short", day: "numeric" })) }).first().click();
    await until(async () => search(page), (x) => x.includes(twin));
    out.push(h.pass("change", "Change links the chosen one by its ID, and the words stay with the first", search(page) === `?proposal=${twin}` && !(await box(page).inputValue()), `${search(page)} ${await box(page).inputValue()}`));
    // It is deleted in the other tab, while it is linked here.
    await tab.evaluate((id) => new Promise((ok) => { const r = indexedDB.open("orkin-proposal-studio"); r.onsuccess = () => { const t = r.result.transaction("proposals", "readwrite"); t.objectStore("proposals").delete(id); t.oncomplete = () => (r.result.close(), ok()); }; }), twin);
    await page.reload();
    await h.settled(page);
    const gone = await until(async () => `${await flat(bar(page))} at${search(page)}`, (t) => /no longer.* at$/.test(t), 10_000);
    out.push(h.pass("deleted", "A deleted proposal leaves the question unlinked, and no other takes its place", /isn’t linked to any other/.test(gone) && search(page) === "" && !(await region(page, "Field notes").count()), `${gone} ${search(page)}`));
    await page.goBack().catch(() => {});
    await sleep(700);
    out.push(h.pass("back", "Back never leads to an account that wasn't chosen", ["", `?proposal=${a.id}`].includes(search(page)) || !/\/intel/.test(page.url()), page.url()));
    out.push(h.pass("second_tab", "The second tab kept its account and its words", (await flat(bar(tab))).includes(b.customer.name) && (await box(tab).inputValue()) === "Typed in the second tab", await flat(bar(tab))));
    await tab.close();
    await h.go(s, `intel?proposal=${a.id}`);
    await until(() => box(page).inputValue(), Boolean, 10_000);
    out.push(h.pass("kept_words", "The unsent words are back with their account", (await box(page).inputValue()) === turn.typed, await box(page).inputValue()));
    await box(page).fill("");
    return out;
  },

  /** The margin leads, the brief's figures come out, and trying things out changes nothing. */
  async margin(s, name, memo, turn, h) {
    const { page } = s, out = [];
    memo.job = memo.first;
    const before = await saved(h, page, memo), standards = JSON.stringify(await h.table(page, "assumptionVersions"));
    await h.go(s, `proposal?id=${memo.first.id}&step=8`);
    await until(() => look(page), (x) => x === "profit");
    await page.setViewportSize({ width: 1366, height: 768 });
    const work = page.getByTestId("worksheet");
    await work.waitFor({ timeout: 15_000 });
    out.push(h.pass("open", "Before the costs are known the margin is open, not zero", (await page.getByTestId("margin").first().innerText()).trim() === "—", await flat(page.getByTestId("profit-figures").first())));
    await fillCosts(page, work, turn.costs);
    const figs = page.getByTestId("profit-figures").first();
    await until(() => flat(figs), (t) => t.includes(turn.lead[0]));
    const seen = await figs.evaluate((el) => { const size = (e) => parseFloat(getComputedStyle(e).fontSize), all = [...document.querySelectorAll("main .num, main b, main h1, main h2, main p")].filter((e) => /[\d$%]/.test(e.textContent) && e.getBoundingClientRect().width), m = el.querySelector("[data-testid=margin]"), p = m.nextElementSibling; return { margin: size(m), profit: size(p), other: Math.max(...all.filter((e) => e !== m && !e.contains(m)).map(size)), bottom: p.getBoundingClientRect().bottom + scrollY, text: el.innerText.replace(/\s+/g, " ") }; });
    out.push(h.pass("first", "The margin is the largest number (48 to 56 px), the profit with its period is below it (18 to 24 px), both without scrolling at 1366 by 768", seen.margin >= 48 && seen.margin <= 56 && seen.profit >= 18 && seen.profit <= 24 && seen.other < seen.margin && seen.bottom < 768, JSON.stringify(seen)));
    out.push(h.pass("lead", `It reads ${turn.lead.join(", ")}`, !lacking(turn.lead, seen.text).length, seen.text));
    await page.evaluate(() => scrollTo(0, 0));
    await h.shot(s, `${name}-margin`, false);
    const compare = region(page, "Compare scenarios"), table = compare.getByTestId("scenarios");
    const columns = async () => table.evaluate((t) => { const rows = [...t.rows].map((r) => [...r.cells].map((c) => c.innerText.replace(/\s+/g, " ").trim())); return rows[0].map((_, i) => rows.map((r) => r[i] ?? "").join(" ")).slice(1); });
    let cols = await columns();
    turn.table.forEach((want, i) => out.push(h.pass("scenario", want.join(", "), !lacking(want, cols[i] ?? "").length, cols[i] ?? "no such column")));
    await compare.scrollIntoViewIfNeeded();
    await h.shot(s, `${name}-scenarios`, false);
    // The price for a margin, and back.
    await compare.getByLabel("Target margin").fill(String(turn.target.margin));
    await compare.getByRole("button", { name: "Find the price" }).click();
    const note = await until(() => flat(compare), (t) => /is the lowest price/.test(t));
    out.push(h.pass("target", `${turn.target.price} is the lowest price that keeps ${turn.target.margin}%`, note.includes(turn.target.price), note.match(/\$[\d,.]+ per \w+ is the lowest[^.]*\.[^.]*\./)?.[0] ?? note.slice(-300)));
    cols = await columns();
    out.push(h.pass("own", "It is in the comparison as a column of its own", cols.length === 4 && cols[3].includes(turn.target.price), cols[3] ?? ""));
    await compare.getByRole("button", { name: "Reset" }).click();
    cols = await until(columns, (c) => c.length === 3);
    out.push(h.pass("reset", "Reset brings back the three it started with", cols.length === 3 && !lacking(turn.table[1], cols[1]).length, cols.join(" | ").slice(0, 300)));
    // The target is a setting of the worksheet. The steps after this one start without it.
    await compare.getByLabel("Target margin").fill("");
    await page.keyboard.press("Tab");
    out.push(h.pass("standards", "The production standards are exactly as they were", JSON.stringify(await h.table(page, "assumptionVersions")) === standards));
    out.push(await wide(h, page));
    out.push(same(h, before, await saved(h, page, memo)));
    return out;
  },

  /** The branch reads what to do, in the order of the work. */
  async tasks(s, name, memo, turn, h) {
    const { page } = s, out = [];
    memo.job = memo.first;
    const before = await saved(h, page, memo);
    await h.go(s, `proposal?id=${memo.first.id}&step=7&view=handoff`);
    await until(() => look(page), (x) => x === "handoff");
    const list = await region(page, "Tasks for the branch").getByRole("listitem").allInnerTexts(), lines = list.map((x) => x.replace(/\s+/g, " ").trim());
    out.push(h.pass("order", `One line per task, in this order: ${turn.order.map(String).join(" → ")}`, lines.length === turn.order.length && turn.order.every((re, i) => re.test(lines[i])), lines.join(" → ")));
    const text = await flat(panel(page));
    out.push(h.pass("no_filler", "No “Check the reported concern” and no “Report as promised”", !/check the reported concern|report as promised/i.test(text), text.match(/check the reported concern|report as promised/i)?.[0] ?? ""));
    out.push(h.pass("draft_scope", "It says that this is a draft scope, not an order", /Draft scope\. Version \d+ isn’t approved or sold/.test(text), text.slice(0, 200)));
    out.push(h.pass("no_price", "No price, cost or negotiation is on it", !/\$|margin|profit/i.test(text), text.match(/.{0,30}(?:\$|margin|profit).{0,30}/i)?.[0] ?? ""));
    const promised = await flat(region(page, "Confirmed reports and promises"));
    out.push(h.pass("promises", "Only what was really promised is listed as a promise", turn.promised ? turn.promised.test(promised) && !/within|24|same.day|insite/i.test(promised) : /Nobody promised/.test(promised), promised));
    const questions = region(page, "Open questions"), field = questions.getByLabel("Who is the site contact, and how do we reach them?");
    await field.fill(turn.contact);
    await sleep(900);
    await page.reload();
    await h.settled(page);
    out.push(h.pass("answers", "Contact and access are open questions that can be answered, and the answer is kept", (await until(() => field.inputValue(), (v) => v === turn.contact, 15_000)) === turn.contact));
    await h.shot(s, `${name}-handoff`, false);
    out.push(await wide(h, page));
    out.push(same(h, before, await saved(h, page, memo)));
    return out;
  },

  /** Ten percent off, and a counteroffer that would cost the monthly coverage. */
  async discount(s, name, memo, turn, h) {
    const { page } = s, out = [];
    memo.job = memo.first;
    const before = await saved(h, page, memo), from = s.calls.length;
    await h.go(s, `proposal?id=${memo.first.id}&step=7&view=negotiate`);
    await until(() => look(page), (x) => x === "negotiate");
    const b = panel(page);
    await b.getByRole("tab", { name: "Message" }).click();
    await b.getByLabel("What did the customer write?").fill(turn.message);
    await b.getByRole("button", { name: "Compare the options" }).click();
    const got = await until(async () => ((await b.getByTestId("scenarios").isVisible().catch(() => false)) ? "compared" : (await b.getByRole("alert").first().isVisible().catch(() => false)) ? await flat(b.getByRole("alert").first()) : ""), Boolean, h.WAIT);
    out.push(h.pass("compared", `${h.ai} read the request`, got === "compared", got || "no answer in time"));
    if (got !== "compared") return out;
    const table = b.getByTestId("scenarios"), columns = () => table.evaluate((t) => { const rows = [...t.rows].map((r) => [...r.cells].map((c) => c.innerText.replace(/\s+/g, " ").trim())); return rows[0].map((_, i) => rows.map((r) => r[i] ?? "").join(" ")).slice(1); });
    let cols = await columns();
    out.push(h.pass("side_by_side", "Original, discount and counteroffer stand next to each other", cols.length === 3 && /^Original quote/.test(cols[0]) && /10% discount/.test(cols[1]) && /^Counteroffer/.test(cols[2]), cols.map((c) => c.slice(0, 40)).join(" | ")));
    [turn.original, turn.discount].forEach((want, i) => out.push(h.pass("column", want.join(", "), !lacking(want, cols[i]).length, cols[i])));
    out.push(h.pass("leads", "The change in margin comes first, then dollars, labor and coverage", await table.evaluate((t) => ["Profit margin", "Profit", "Labor", "Coverage"].every((x, i) => t.tBodies[0].rows[i].cells[0].innerText.trim() === x)), await table.evaluate((t) => [...t.tBodies[0].rows].map((r) => r.cells[0].innerText.trim()).join(", "))));
    // Less work at their price: 20 stations at each service.
    await b.getByRole("button", { name: /^Counteroffer/ }).click();
    await b.getByRole("tab", { name: "Less work" }).click();
    await b.getByRole("textbox", { name: /at each service/i }).fill(String(turn.devices));
    await page.keyboard.press("Tab");
    const lost = b.getByRole("alert", { name: "Less coverage" });
    await lost.waitFor({ timeout: 10_000 }).catch(() => {});
    const warned = await flat(lost).catch(() => ""), reply = b.getByLabel("Reply to the customer"), copy = b.getByRole("button", { name: /^Copy reply/ }), review = b.getByRole("button", { name: "Review change" });
    out.push(h.pass("lost", `The lost coverage is said in numbers: ${turn.lost}`, turn.lost.test(warned), warned || "nothing was said"));
    const written = await until(async () => ((await reply.isVisible().catch(() => false)) ? reply.inputValue() : ""), (t) => t.length > 40, h.WAIT);
    out.push(h.pass("held", "Neither the reply nor the change can be used before that is confirmed", (await copy.isDisabled()) && (await review.isDisabled())));
    await sleep(500);
    await h.shot(s, `${name}-counteroffer`);
    cols = await columns();
    out.push(h.pass("counter", turn.counter.join(", "), !lacking(turn.counter, cols[2]).length, cols[2]));
    out.push(h.pass("honest", `${h.ai}'s reply says that fewer stations are checked`, turn.says.every((re) => re.test(written)), written));
    out.push(h.pass("clean", "Nothing internal is in the reply", !PRIVATE.test(written) && !/50\.39|46\.54|\$40\b|7,?256/.test(written), written.match(PRIVATE)?.[0] ?? ""));
    await lost.getByRole("checkbox").check();
    out.push(h.pass("open", "After the yes both can be used", (await copy.isEnabled()) && (await review.isEnabled())));
    await copy.click();
    out.push(h.pass("copy", "Copy reply copies the words and nothing else", (await page.evaluate(() => window.__copied ?? "")) === (await reply.inputValue())));
    await review.click();
    await b.getByRole("button", { name: "Apply revision" }).waitFor({ timeout: 20_000 });
    out.push(h.pass("confirm", "The exact change is shown, and it needs a deliberate yes", (await b.getByRole("button", { name: "Apply revision" }).isDisabled()) && !lacking(turn.change, await flat(b)).length, (await flat(b)).slice(0, 400)));
    await b.getByRole("button", { name: "Cancel" }).first().click();
    const sent = await sentSince(s, from), secret = /\b(?:margin|profit|markup|commission)\b[^"]{0,40}\d|50\.39|46\.54|7,?256|4,?984|\$540\b/i;
    out.push(h.pass("private", "No cost, margin or new price went out", sent.length > 0 && !sent.some((c) => secret.test(c.sent)), sent.map((c) => c.sent.match(secret)?.[0]).filter(Boolean).join(", ") || `${sent.length} requests read`));
    out.push(same(h, before, await saved(h, page, memo)));
    return out;
  },

  /** The live check runs in one tab while the work stays open in another. */
  async check(s, name, memo, turn, h) {
    const { page } = s, out = [];
    memo.job = memo.first;
    await fromLibrary(s, h, memo.first);
    const tab = await s.ctx.newPage();
    await tab.addInitScript(() => sessionStorage.setItem("ops-intro-seen", "1"));
    await tab.goto(new URL("./", page.url()).href.replace(/proposal.*$/, ""), { waitUntil: "load" });
    await tab.getByText("Current account").first().waitFor({ timeout: 30_000 });
    await h.go(s, "settings#ai");
    const start = page.getByRole("button", { name: /^(?:Run the check|Check again)$/ }), panel_ = page.getByRole("button", { name: /^Check that everything works/ });
    if (!(await start.isVisible().catch(() => false))) await panel_.click();
    const never = () => until(() => page.getByText(/hasn’t been checked with this key and this version yet/).innerText({ timeout: 1000 }), Boolean, 8000);
    out.push(h.pass("none_yet", "Before the first run it says that nothing was checked yet", !!(await never())));
    const quiet = (id, how, w) => out.push(h.pass(id, `${how}: the other tab never changed, and no sample came near the proposals`, w.seen.length === 1 && w.stored.length === 1 && w.seen[0].includes(memo.first.customer.name) && !/Maple Court/.test(w.seen.concat(w.stored).join()), `${w.seen.length} pictures, ${w.stored.length} stored lists: ${w.seen.join(" || ")}`));
    const done = () => page.getByRole("button", { name: "Check again" }).isVisible();
    await start.click();
    await sleep(300);
    quiet("success", "While the check runs", await watch(tab, h, done));
    const about = await flat(page.getByTestId("check-about")), lines = await flat(page.getByTestId("check-lines"));
    out.push(h.pass("passed", "It writes, changes, prints and reads a customer's request", await page.getByText(`Everything works with ${h.ai}`).isVisible().catch(() => false), lines));
    out.push(h.pass("bound", "The result names the AI, the model that answered, the build, the time and the connection", about.startsWith(h.ai) && h.model.test(about) && /build \S+/.test(about) && /\d{1,2}:\d{2}:\d{2}/.test(about) && /connection \d+$/.test(about), about));
    await page.getByTestId("check-lines").scrollIntoViewIfNeeded();
    await h.shot(s, `${name}-check`, false);
    out.push(h.pass("gone", "Its sample is deleted, place and all", !(await leftovers(page)).length, (await leftovers(page)).join(", ")));
    // The other AI doesn't inherit it, and it comes back with the one it belongs to.
    const pick = (n) => page.getByRole("group", { name: "Which AI writes" }).getByRole("tab", { name: n, exact: true }).click();
    const other = h.ai === "Claude" ? "OpenAI" : "Claude";
    await pick(other);
    await sleep(700);
    out.push(h.pass("other_ai", `${other} doesn't show ${h.ai}'s result`, !(await page.getByText(/Everything works/).count()) && !(await page.getByTestId("check-about").count())));
    await pick(h.ai);
    await sleep(700);
    if (!(await start.isVisible().catch(() => false))) await panel_.click();
    out.push(h.pass("own_ai", `With ${h.ai} back, its own result is there`, (await flat(page.getByTestId("check-about")).catch(() => "")) === about));
    // Stopped halfway.
    const from = s.calls.length;
    await start.click();
    await until(async () => String(s.calls.length > from || (await page.getByRole("button", { name: "Stop", exact: true }).isVisible())), (x) => x === "true", 10_000);
    await sleep(turn.stopAfter ?? 1500);
    const w = watch(tab, h, done);
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    quiet("stopped", "Stopped halfway", await w);
    out.push(h.pass("stopped_says", "It says that it was stopped, and leaves nothing behind", (await page.getByText("Stopped before it was finished").isVisible()) && !(await leftovers(page)).length && !(await page.getByText(/Everything works/).count())));
    // Without a connection it fails, and says so.
    s.expected = true;
    await start.click();
    await s.ctx.setOffline(true);
    quiet("failed", "While it fails", await watch(tab, h, done));
    await s.ctx.setOffline(false);
    s.expected = false;
    out.push(h.pass("failed_says", "A failure is a failure, with the reason", (await page.getByText("Something needs a look").isVisible().catch(() => false)) && /connection|internet|offline|stopped/i.test(await flat(page.getByTestId("check-lines"))) && !(await leftovers(page)).length, await flat(page.getByTestId("check-lines"))));
    // Pausing the connection and allowing it again is a new connection: what was shown before says nothing about it.
    const allow = page.getByRole("switch", { name: new RegExp(`^Send what I type and attach to ${h.ai}`) });
    await allow.click();
    await sleep(500);
    await allow.click();
    await sleep(700);
    if (!(await start.isVisible().catch(() => false))) await panel_.click();
    out.push(h.pass("new_connection", "After the connection was changed the old result is gone", !!(await never()) && !(await page.getByTestId("check-about").count())));
    await tab.close();
    await h.go(s, "");
    out.push(h.pass("same_account", "The Dashboard still leads with the account it had", (await flat(region(page, "Current account"))).includes(memo.first.customer.name), await flat(region(page, "Current account"))));
    return out;
  },

  /** The notes say nothing about how often. A guess is named as one before the PDF goes out. */
  async unsaid(s, name, memo, turn, h) {
    const { page } = s, out = await DESK.start(s, name, memo, turn, h);
    if (!memo.job) return out;
    const about = memo.job.chat.flatMap((t) => t.assumptions ?? []).join(" ");
    out.push(h.pass("assumed", "The chat says which schedule it assumed", /No schedule was given\. I used .+ service\./.test(about), about || "nothing was said"));
    await h.go(s, `proposal?id=${memo.job.id}&step=7`);
    const t = await ready(page);
    out.push(h.pass("pointed_out", "The review points it out right under its status, with the way to change it", /^Ready to send/.test(t) && /Service frequency isn’t given You didn’t say how often\. The proposal says [\w -]+\. Tell the chat, or change it under Services\. Open Services/.test(t), t));
    await h.shot(s, `${name}-review`, false);
    return out;
  },
  /** Told once, the note is gone and the document says it. */
  async told(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await h.go(s, `compose?id=${memo.job.id}`);
    const n = await page.locator("[data-turn]").count().catch(() => 0);
    await page.getByLabel("Message the proposal engine").fill(turn.tell);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const got = await h.reply(page, memo.job.chat.filter((x) => x.role === "assistant").length);
    out.push(h.pass("reply", "The request was answered", !got.fault, got.fault || `${n} turns before`));
    if (got.fault) return out;
    memo.job = got.job;
    out.push(h.pass("monthly", "The proposal has the schedule that was given", memo.job.programs.every((x) => x.frequency.kind === "monthly"), memo.job.programs.map((x) => x.frequency.kind).join(", ")));
    await h.go(s, `proposal?id=${memo.job.id}&step=7`);
    const t = await ready(page);
    out.push(h.pass("gone", "The review has nothing more to say about it", /^Ready to send/.test(t) && !/frequency isn’t given/.test(t), t));
    return out;
  },

  /** The smaller scope is agreed. The AI updates the wording, and the new document has to say the new coverage. */
  async applied(s, name, memo, turn, h) {
    const { page } = s, out = [];
    memo.job = memo.first;
    const before = await saved(h, page, memo);
    await h.go(s, `proposal?id=${memo.first.id}&step=7&view=negotiate`);
    await until(() => look(page), (x) => x === "negotiate");
    const b = panel(page);
    await b.getByTestId("scenarios").waitFor({ timeout: 20_000 });
    await b.getByRole("button", { name: /^Counteroffer/ }).click();
    const lost = b.getByRole("alert", { name: "Less coverage" });
    await lost.waitFor({ timeout: 15_000 });
    if (!(await lost.getByRole("checkbox").isChecked())) await lost.getByRole("checkbox").check();
    await b.getByRole("button", { name: "Review change" }).click();
    await b.getByRole("button", { name: "Apply revision" }).waitFor({ timeout: 20_000 });
    out.push(h.pass("again", "The comparison is still there after leaving the page", true));
    await b.getByRole("checkbox").last().check();
    await b.getByRole("button", { name: "Apply revision" }).click();
    await b.getByTestId("refresh-state").waitFor({ timeout: 30_000 });
    out.push(...(await rewritten(s, b, h)));
    await h.shot(s, `${name}-applied`, false);
    const now = await saved(h, page, memo);
    out.push(h.pass("version", "It is a new version, and the one before stays in the history", (now.quote?.version ?? 0) > (before.quote?.version ?? 0) && (await h.table(page, "versions")).some((v) => v.proposalId === now.id), `version ${before.quote?.version} to ${now.quote?.version}`));
    memo.job = now;
    memo.first = now;
    await h.go(s, `compose?id=${now.id}`);
    await page.getByTestId("understood-strip").first().waitFor({ timeout: 20_000 });
    return out;
  },
};
export const ACCOUNTS = Object.fromEntries(Object.entries(steps).map(([name, run]) => [name, async (s, ...rest) => (await s.page.setViewportSize({ width: 1440, height: 900 }), run(s, ...rest))]));
