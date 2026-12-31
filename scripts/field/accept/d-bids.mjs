// The purchasing window: what is open and what isn't, the next date that counts, contracts that end, the watchlist and the calendar files.
import { readFileSync } from "node:fs";
import { day, NOTICES } from "./sources.mjs";
import { FAILS, field, setClock, sleep, stored, until, visit } from "./stage.mjs";

export const engines = ["chromium", "webkit"];
const said = (d, long = false) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { ...(long ? { weekday: "short" } : {}), month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function run(t, { engine, profile }) {
  const size = engine === "webkit" ? "iphone" : "desktop", phone = size === "iphone";
  const v = await visit(profile, { size });
  t.watch(v.page);
  let w = await field(v, "field");
  const back = async () => phone && (await w.$(".fdBack").isVisible().catch(() => false)) && w.$(".fdBack").click();
  const pick = async (name) => {
    await back();
    await w.$("#fdList .fdItem").filter({ hasText: name }).first().click();
    return w.text("#fdRight");
  };
  const save = async (press) => {
    const [d] = await Promise.all([v.page.waitForEvent("download", { timeout: 8000 }), press()]);
    return { name: d.suggestedFilename(), text: readFileSync(await d.path(), "utf8") };
  };

  // ── The review list: an open notice comes first, and it is from a copy
  await until(() => w.text(".fdCells"), (x) => /\d open notice/.test(x) && /\d contracts end/.test(x), 15_000);
  await until(() => w.text("#fdFrom"), (x) => /Detroit as of/.test(x));
  const first = await w.text("#fdList .fdItem");
  await t.ok("An open notice stands above every place in the review list", /Pest Control Services/.test(first) && /Due Jan 9, 2027, 5:00 PM/.test(first), first);
  const head = `${await w.text(".fdListHead")} ${await w.text(".fdToday")}`, own = await pick("Pest Control Services");
  await t.ok("There, too, it is said that the notice comes from a copy and of what day", /(copy|SAM\.gov)[^.]{0,40}Dec 31/i.test(head) || /copy[^.]{0,40}Dec 31/i.test(own), `${head} … ${own.slice(0, 260)}`);

  // ── The Bid desk
  await back();
  await w.$(".fdTabs [data-n=bids]").click();
  await w.see("#fdList .fdItem");
  await t.reads("The Bid desk names the copy and its day, and that it isn't live", () => w.text(".fdSource"), phone ? /Copy from Dec 31, 2026/ : /Copy from Dec 31, 2026 SAM\.gov.*Not live: confirm on the official page/);
  const groups = await w.f.$$eval("#fdList .fdItem", (rows) => rows.map((b) => {
    let h = b.previousElementSibling;
    while (h && !h.matches(".fdGroup")) h = h.previousElementSibling;
    return `${h?.textContent}: ${b.querySelector("strong").textContent}`;
  }));
  const of = (words) => groups.find((g) => g.includes(words)) ?? "";
  await t.ok("Only the one with an exact time ahead counts as open", groups.filter((g) => g.startsWith("Deadline confirmed")).length === 1 && of("Deadline confirmed: Pest Control Services") !== "", groups.join(" | "));
  await t.ok("A date without a time, and one without a zone, have to be checked first", /^Check the status first/.test(of("day only")) && /^Check the status first/.test(of("no zone")), groups.join(" | "));
  await t.ok("Market research is an early signal, no bid", /^Early signals/.test(of("market research")), groups.join(" | "));
  await t.ok("What closed and what was canceled is past", /^Past/.test(of("Harbor Station")) && /^Past/.test(of("CANCELED")), groups.join(" | "));
  await t.ok("Another state's notice isn't in the list", !of("Toledo"), groups.join(" | "));

  const open = await pick("Pest Control Services");
  await t.ok("The amended notice shows both versions and what moved", /Versions of this notice/i.test(open) && /Due Mon, Jan 4, 2027/.test(open) && /Deadline extended/.test(open), open.slice(open.search(/Versions/i), open.search(/Versions/i) + 300));
  const next = await w.text("#fdRight .fdControl");
  await t.ok("The next date that counts isn't later than the site visit the notice itself names", /site (visit|walk)|January 5|Jan 5|read below|named? in the notice/i.test(next), next);
  const off = await pick("CANCELED");
  const count = await w.text("#fdRight .fdControl");
  await t.ok("A canceled notice has no countdown any more", /Canceled/.test(off) && !/\b9 days\b/.test(count), count);
  const shut = await pick("Harbor Station");
  await t.ok("A closed one says that its time has passed", /Closed/.test(shut) && /The response time has passed/.test(shut) && !/\d+ days/.test(await w.text("#fdRight .fdControl")), shut.slice(0, 500));
  const noTime = await pick("day only");
  await t.ok("Without a time the desk doesn't make one up", /No time published\. Confirm it with the issuer/.test(noTime) && !/5:00 PM|11:59/.test(noTime), noTime.slice(0, 500));
  const noZone = await pick("no zone");
  await t.ok("Without a zone it says so", /No time zone published/.test(noZone), noZone.slice(0, 500));
  await t.ok("What isn't stated is not called no requirement", /Insurance Not stated in this record/.test(open) && /Not stated doesn.t mean there is no requirement/.test(open));

  // ── The review sheet: a missed walk, the question cutoff, the decision
  await pick("Pest Control Services");
  await w.$("#fdRight [data-fd=review]").click();
  await w.see("#fdSheet .fdAskRow");
  const fact = (k) => w.$(`#fdSheet [data-fact=${k}]`);
  await fact("walk").locator("[data-n='walk|set']").click();
  await fact("walk").locator("[name=at]").fill(`${day(-2)}T10:00`);
  await fact("walk").locator(".fdSwitch:has([name=mandatory])").click();
  await t.reads("A mandatory walk that has passed is an alert, not a footnote", () => w.text("#fdControl"), new RegExp(`mandatory site walk was on ${said(day(-2), true)}.*Ask the contracting office whether you can still bid`));
  await fact("walk").locator(".fdSwitch:has([name=attended])").click();
  await t.reads("Whoever was there loses the alert", () => w.text("#fdControl"), (x) => !/mandatory site walk was on/.test(x));
  await fact("questions").locator("[data-n='questions|set']").click();
  await fact("questions").locator("[name=at]").fill(`${day(6)}T16:00`);
  await t.reads("The question cutoff becomes the next date once it is entered", () => w.text("#fdControl"), /6 days.*Questions due.*Jan 6, 2027, 4:00 PM \(Eastern\)/);
  await fact("insurance").locator("[data-n='insurance|none']").click();
  await w.$("#fdSheet [name=paper]").first().check({ force: true });
  await w.$("#fdSheet [data-fd=call][data-n=pursue]").click();
  await w.$("#fdSheet [data-fd=reason]").first().click();
  await w.$("#fdSheet [name=note]").fill("Fits the northern route");
  await w.$("#fdSheet [data-fd=closesheet]").first().click();
  await t.reads("The decision stands with the notice", () => w.text("#fdWatch"), /Pursue Fits our service\. Fits the northern route/);
  const due = await save(() => w.$("#fdRight [data-fd=due]").click());
  await t.ok("The deadline's calendar file has the exact moment, also in another zone", /DTSTART:20270109T220000Z/.test(due.text) && /BEGIN:VCALENDAR/.test(due.text) && /sam\.gov/.test(due.text.replace(/\r\n /g, "")), due.text.slice(0, 400));
  await t.ok("and next to it stands that the file doesn't follow a change", /A calendar file is a copy\. It doesn.t change/.test(await w.text("#fdRight")));

  // ── Contracts that end
  await back();
  await w.$(".fdBidSwitch [data-n=renewals]").click();
  await w.see("#fdList .fdItem");
  const list = await w.text("#fdList");
  await t.ok("The one that ends in days comes first, our own stands apart", /^Can.t wait 12 days City of Detroit/i.test(list) && /Yours to defend 95 days City of Detroit, City Airport/i.test(list), list.slice(0, 300));
  const tags = [];
  for (const name of ["General Services", "Marquette", "Flint", "Armories", "Saginaw", "City Airport"]) {
    const x = await pick(name), tag = await w.text("#fdRight .fdTag");
    tags.push(tag);
    if (/\bopen (for|notice|bid|solicitation)|^open$/i.test(tag) || !/An end date isn.t a solicitation/.test(x)) tags.push(`WRONG at ${name}`);
  }
  await t.ok("No contract is called open, and each says that an end date is no solicitation", !tags.some((x) => /WRONG/.test(x)), tags.join(" | "));
  const flint = await pick("Flint");
  await t.ok("Option years are not an extension", new RegExp(`With every option used: ${said(day(880))}\\. An option year isn.t an extension until the agency uses it`).test(flint), flint.slice(0, 500));
  await t.ok("The amount is what is on record, not a yearly price", /\$42,000 Committed so far\. Not a yearly price/.test(flint), flint.slice(0, 900));

  // ── The watchlist: 180, 120, 90 and 30 days
  await w.$("#fdRight [data-fd=watch]").click();
  await w.see("#fdWatch .fdMarks");
  const marks = () => w.f.$$eval("#fdWatch .fdMarks button", (b) => b.map((x) => x.innerText.replace(/\s+/g, " ").trim()));
  const end = day(150), at = (n) => new Date(Date.parse(end) - n * 864e5).toISOString().slice(0, 10), short = (d) => said(d).replace(/, \d{4}$/, "");
  const got = await marks();
  await t.ok("A watched contract gets its dates at 180, 120, 90 and 30 days before the end", [180, 120, 90, 30].every((n, i) => got[i]?.startsWith(`${n} ${short(at(n))}`)), got.join(" | "));
  await t.ok("The mark that had passed before isn't called reviewed", !/Done/.test(got[0] ?? ""), got[0]);
  await t.ok("It says that nothing reminds the rep while the app is closed", /can.t remind you while it is closed/.test(await w.text("#fdWatch")));
  const plan = await save(() => w.$("#fdWatch [data-fd=ics]").click()), lines = plan.text.replace(/\r\n /g, "");
  await t.ok("Its calendar file has the dates that are ahead, as whole days", [120, 90, 30].every((n) => lines.includes(`DTSTART;VALUE=DATE:${at(n).replace(/-/g, "")}`)) && !lines.includes(at(180).replace(/-/g, "")) && /An end date is not a solicitation/.test(lines), lines.slice(0, 500));
  await w.$("#fdWatch [data-fd=mark][data-n='90']").click();
  await t.reads("A mark can be turned off", async () => (await marks())[2], /Off$/);
  await w.$("#fdWatch [data-fd=mark][data-n='90']").click();
  // The most urgent one: every mark lies behind it.
  await pick("Marquette");
  await w.$("#fdRight [data-fd=watch]").click();
  await w.see("#fdWatch .fdMarks");
  await back();
  await w.$(".fdTabs [data-n=watch]").click();
  const kept = await w.text("#fdList");
  const urgent = await w.f.$$eval("#fdList .fdItem", (b) => b.map((x) => x.innerText.replace(/\s+/g, " ")).find((x) => /Marquette/.test(x)) ?? "");
  await t.ok("A watched contract that ends in 20 days isn't said to have no date ahead", !/no date ahead/i.test(urgent), urgent);
  await t.ok("The watchlist has the notice and both contracts", /Pest Control Services/.test(kept) && /Flint/.test(kept) && /Marquette/.test(kept), kept);
  const shelf = await until(() => stored(v.page, "meta", "field:watch"), (x) => x?.value?.items?.length === 3);
  await t.ok("It is in the app's own database, so it is in the backup", shelf?.value?.items?.length === 3 && shelf.value.items.some((x) => x.call === "pursue"), JSON.stringify(shelf)?.slice(0, 200));

  // ── A month later: another version of the copy, and the first mark is due
  const changed = NOTICES.map((n) => (n.NoticeId[0] === "a" ? { ...n, ResponseDeadLine: `${day(45)}T17:00:00-05:00`, PopStreetAddress: "300 Harbor Lane" } : n)).concat([{ ...NOTICES[1], NoticeId: "9".repeat(32), "Sol#": "MADE-26-Q-0099", Title: "Termite Control Services, new", PostedDate: `${day(29)} 10:00:00`, ResponseDeadLine: `${day(50)}T17:00:00-05:00` }]);
  v.src.copies({ notices: changed, made: day(30) });
  await setClock(v.ctx, `${day(30)}T17:00:00.000Z`);
  w = await field(v, "field");
  await until(() => w.text(".fdCells"), (x) => /open notice/.test(x), 15_000);
  await w.$(".fdTabs [data-n=bids]").click();
  await w.see("#fdList .fdItem");
  await t.reads("The new copy says its new day", () => w.text(".fdSource"), /Copy from Jan 30, 2027/);
  await t.reads("What is new and what changed since the last look is counted", () => w.text("#fdSince"), /Since Dec 31.*1 new.*changed/i);
  await pick("Pest Control Services");
  const diff = await w.text("#fdRight .fdDiff");
  await t.ok("The two versions are compared: the deadline and the site, before and after", /Deadline extended.*Jan 9, 2027.*Feb 14, 2027/.test(diff) && /Site/.test(diff) && /300 Harbor Lane/.test(diff), diff);
  await back();
  await w.$(".fdTabs [data-n=watch]").click();
  await t.reads("The mark of 120 days asks for its review on its day", () => w.text("#fdList"), /Flint.*?Review now|Review now.*?Flint/);
  await pick("Flint");
  await w.$("#fdWatch [data-fd=markdone]").click();
  await t.reads("Reviewed today is kept", async () => (await marks())[1], /Done$/);
  await pick("Pest Control Services");
  await t.ok("The rep's own review of the notice is still there after the change", /Pursue/.test(await w.text("#fdWatch")) && /Insurance No requirement Your note/.test(await w.text("#fdRight")), (await w.text("#fdRight")).slice(0, 900));

  // ── A copy that is too old, one that is missing, contracts that don't answer
  v.src.copies({ made: day(10) });
  w = await field(v, "field");
  await until(() => w.text(".fdCells"), (x) => /open notice/.test(x), 15_000);
  await w.$(".fdTabs [data-n=bids]").click();
  await w.see("#fdList .fdItem");
  await t.reads("From a copy of 20 days ago nothing is called open", () => w.text("#fdFilters"), /Open 0/);
  await w.$(".fdSource summary").click();
  await t.reads("and it says why", () => w.text(".fdSource"), /This copy is 20 days old, so nothing in it is called open/);
  // Somebody who was here before sees the last answers. That today's check failed has to be said.
  for (const n of ["contracts", "city-contracts", "food-repeat"]) v.src.set(n, FAILS);
  // Not in the same minutes: an answer that fresh isn't asked for again.
  await setClock(v.ctx, `${day(31)}T17:00:00.000Z`);
  w = await field(v, "field");
  await until(() => w.text(".fdCells"), (x) => /contracts? ends? in/.test(x), 15_000);
  await t.reads("The last answers are shown when a check fails, and that it failed is said", () => w.text(".fdTop"), /didn.t answer just now\. This is the answer of (?:Dec 31|Jan 30)/, 12_000);
  await v.end();

  const v2 = await visit(profile, { size, answers: { contracts: FAILS, "city-contracts": FAILS } });
  t.watch(v2.page);
  await v2.ctx.route((u) => u.pathname.endsWith("/field-data/notices.json"), (r) => r.fulfill({ status: 404, body: "" }));
  w = await field(v2, "field");
  await w.$(".fdTabs [data-n=bids]").click();
  await t.reads("Without the copy there is a sentence and no row", async () => `${await w.text("#fdNotice")} rows: ${await w.$("#fdList .fdItem").count()}`, /copy of the federal notices isn.t on this site yet.*rows: 0/, 15_000);
  await w.$(".fdBidSwitch [data-n=renewals]").click();
  await t.reads("When no contract source answers, nothing is found or ruled out", async () => `${await w.text("#fdNotice")} rows: ${await w.$("#fdList .fdItem").count()}`, /isn.t answering right now\. Nothing was found or ruled out.*rows: 0/, 20_000);
  await w.$(".fdBidSwitch [data-n=portals]").click();
  await sleep(300);
  const portals = await w.f.$$eval(".fdPortals a.button", (a) => a.map((x) => x.href));
  await t.ok("The nine official pages open by themselves and are not said to be searched", portals.length === 9 && portals.every((p) => p.startsWith("https://")) && /The desk doesn.t search them/.test(await w.text(".fdPortals")), portals.join(" "));
  // ── Half an answer: the city's list is missing, and nothing federal ends soon
  const v3 = await visit(profile, { size, answers: { "city-contracts": FAILS, contracts: () => ({ results: [], page_metadata: { hasNext: false } }) } });
  t.watch(v3.page);
  w = await field(v3, "field");
  await until(() => w.text(".fdCells"), (x) => /contracts? ends?|contract/.test(x), 20_000);
  await sleep(600);
  const half = `${await w.text(".fdUrgent")} ${await w.text(".fdCells")}`;
  await t.ok("When the city's contract list doesn't answer, the desk gives no all-clear", !/no contract is about to run out/i.test(half) || /didn.t answer|missing/i.test(half), half);
  await t.ok("and says which list is missing", /city|Detroit/i.test(half) && /didn.t answer|missing|couldn.t be read/i.test(half), half);
  await v3.end();

  await t.ok("All of this was free: no AI was asked", !v.src.paid().length && !v2.src.paid().length);
  await t.ok("No errors on the page", ![...v.faults(), ...v2.faults()].length, [...v.faults(), ...v2.faults()].join(" | "));
  await v2.end();
}
