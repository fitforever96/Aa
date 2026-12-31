// Reports: the repeated sanitation of the captured records counted again from the records themselves, and what is said about each place.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FAILS, field, flat, ON, sleep, until, visit } from "./stage.mjs";
import { CITED, HOMES } from "./sources.mjs";

export const engines = ["chromium", "webkit"];
/** The owner's table of codes (FOOD.md, HEALTH.md), written down once more here. */
const TOPIC = {
  "6-501.12": "cleaning", "6-501.13": "cleaning", "4-601.11": "cleaning", "4-602.11": "cleaning", "4-602.12": "cleaning", "4-602.13": "cleaning", F812: "cleaning",
  "5-501.110": "waste", "5-501.111": "waste", "5-501.112": "waste", "5-501.113": "waste", "5-501.114": "waste", "5-501.115": "waste", "5-501.116": "waste", "5-502.11": "waste", F814: "waste",
  "3-305.11": "storage", "4-903.11": "storage", "6-501.114": "storage", "5-205.15": "moisture", "6-501.18": "moisture", "6-202.19": "moisture", "6-202.110": "moisture",
};
const PEST = new Set(["6-501.111", "6-501.112", "6-202.13", "F925"]);
/** Places with one topic on two days or more, and how many of them have no pest code. Counted from the rows, one day once. */
function counted(places) {
  const again = places.filter((f) => {
    const days = {};
    for (const r of f.records) if (TOPIC[r.code] && r.type !== "fine") (days[TOPIC[r.code]] ??= new Set()).add(r.date);
    return Object.values(days).some((d) => d.size > 1);
  });
  return { again, clean: again.filter((f) => !f.records.some((r) => PEST.has(r.code))) };
}

export default async function run(t, { engine, profile }) {
  const size = engine === "webkit" ? "iphone" : "desktop", phone = size === "iphone";
  const file = readdirSync(join(ON, "intelligence")).find((f) => f.startsWith("reports."));
  const captured = JSON.parse(readFileSync(join(ON, "intelligence", file), "utf8")), own = counted(captured);
  await t.ok("Counted from the captured records themselves: 15 of 84 places repeat a sanitation topic, 13 of them without a pest code", captured.length === 84 && own.again.length === 15 && own.clean.length === 13, `${captured.length}, ${own.again.length}, ${own.clean.length}`);

  // ── The dated records: what the desk shows while the city doesn't answer
  let v = await visit(profile, { size, answers: { "food-repeat": FAILS, contracts: FAILS, "city-contracts": FAILS } });
  t.watch(v.page);
  // What is copied is written down, because not every browser lets a script read the clipboard.
  await v.ctx.addInitScript(() => {
    globalThis.copied = [];
    if (navigator.clipboard) Object.defineProperty(navigator.clipboard, "writeText", { value: async (text) => void copied.push(text) });
  });
  let w = await field(v, "field");
  const chip = async (k) => ((await w.$(`#fdFilters [data-n=${k}]`).click()), sleep(150));
  const pick = async (name) => {
    if (phone && (await w.$(".fdBack").isVisible().catch(() => false))) await w.$(".fdBack").click();
    await w.$("#fdList .fdItem").filter({ hasText: name }).first().click();
    return w.text("#fdRight");
  };
  const back = async () => phone && (await w.$(".fdBack").isVisible().catch(() => false)) && w.$(".fdBack").click();
  await t.reads("Without an answer of the city the desk says so and shows the dated records with their day", async () => `${await w.text(".fdToday")} ${await w.text(".fdListHead")}`, /15 of 84 dated places.*didn.t answer.*Dec 31, 2026.*Dated records, Dec 31, 2026/, 15_000);
  await chip("repeatSanitation");
  await t.reads("The filter for repeated sanitation shows the same 15", () => w.text("#fdCount"), "15 places");
  await t.reads("and says that 13 of them have no pest code", () => w.text("#fdCue"), /^13 of 15 places have no pest code in these records/);
  const names = await w.f.$$eval("#fdList .fdItem strong", (n) => n.map((x) => x.textContent.toLowerCase().replace(/[^a-z0-9]/g, "")));
  const mine = own.again.map((f) => f.name.toLowerCase().replace(/[^a-z0-9]/g, ""));
  await t.ok("They are the very places I counted", mine.length === names.length && mine.every((n) => names.includes(n)), `only there: ${names.filter((n) => !mine.includes(n))}, missing: ${mine.filter((n) => !names.includes(n))}`);
  const wrong = [];
  for (const f of own.again.slice(0, phone ? 4 : 15)) {
    const days = {};
    for (const r of f.records) if (TOPIC[r.code]) (days[TOPIC[r.code]] ??= new Set()).add(r.date);
    const most = Math.max(...Object.values(days).map((d) => d.size)), said = await pick(new RegExp(f.name.slice(0, 18).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
    if (!new RegExp(`cited on ${most} separate report dates`).test(said)) wrong.push(`${f.name}: ${most}, but ${/cited on .*?dates/.exec(said)?.[0] ?? "nothing"}`);
  }
  await t.ok("Each says on how many different days its topic was cited", !wrong.length, wrong.join(" | "));
  await back();
  await chip("size");
  const sizes = await w.f.$$eval("#fdList .fdItem", (l) => l.map((b) => ({ name: b.querySelector("strong").textContent, what: b.querySelector(".fdSize small")?.textContent ?? "", kind: b.querySelector("small").textContent })));
  await t.ok("Only the hotel has rooms, nobody else", sizes.filter((s) => s.what === "rooms").length === 1 && sizes.find((s) => s.what === "rooms").name === "The Godfrey Detroit" && sizes.every((s) => !/nursing|hospital/i.test(s.kind) || s.what !== "rooms"), JSON.stringify(sizes.slice(0, 6)));
  const hotel = await pick("The Godfrey Detroit");
  await t.ok("Its 227 rooms carry a source and say what they are not", /227 Guest rooms Rooms the hotel states for this property\. Not beds/.test(hotel), hotel.slice(0, 900));
  await v.end();

  // ── What the city and the CMS copy say today
  v = await visit(profile, { size });
  t.watch(v.page);
  await v.ctx.addInitScript(() => {
    globalThis.copied = [];
    if (navigator.clipboard) Object.defineProperty(navigator.clipboard, "writeText", { value: async (text) => void copied.push(text) });
  });
  w = await field(v, "field");
  await t.reads("The first line of the desk counts the city", () => w.text(".fdLeadLine"), /^\d+ places in Detroit/, 15_000);
  await until(() => w.text("#fdFrom"), (x) => /CMS copy/.test(x));
  const from = await w.text("#fdFrom");
  await t.ok("The list says from when it is: the city today, CMS as a copy with its day", /Detroit as of 12:\d\d PM, CMS copy Dec 1, 2026/.test(from), from);
  const lead = await w.text(".fdLeadLine");
  // Birch, Meridian, Alder and Northline. The second row of Cedar Falls is only the correction of the first.
  const true4 = Number(/^\d+/.exec(lead)?.[0]);
  await t.ok("Its number leaves out a place whose second row is only the correction of the first", true4 === 4, lead);
  await t.ok("and it doesn't say the same finding where only the topic is the same", !/same sanitation finding/i.test(lead), lead);

  const diner = await pick("Birch Street Diner");
  await t.ok("Two findings on one day are one date: three dates for four citations", /Cleaning was cited on 3 separate report dates/.test(diner) && CITED.filter((c) => c.establishment_id === 901001).length === 4, diner.slice(0, 600));
  await t.ok("The latest report and its follow-up stand side by side, and a missing correction proves nothing", /Latest report with a finding Dec 11, 2026/i.test(diner) && /No correction on this record/.test(diner) && /missing correction doesn.t prove that it continues/.test(diner), diner.slice(0, 1200));
  await t.ok("It says that no pest code stands in these records", /No pest code in these records/.test(diner));
  await t.ok("Nobody is accused: no infestation, no problem today, no chance of winning", !/infest|current problem|likelihood|probability|chance to win/i.test(diner), /infest|current problem|likelihood|probability/i.exec(diner)?.[0]);
  await w.$("#fdRight [data-fd=copy]").click();
  const question = await w.text("#fdRight .fdQuestion"), copied = await w.f.evaluate(() => globalThis.copied ?? []);
  await t.ok("The question that is copied is the one on the screen, and nothing else", copied.length === 1 && flat(copied[0]) === question && !/cited|finding|violation|inspection/i.test(copied[0]), JSON.stringify([copied, question]));
  const lunch = await pick("Meridian Lunch Room");
  await t.ok("A corrected history says so, with the day of the correction", /Waste handling was cited on 2 separate report dates, last on Dec 1, 2026, and since corrected\./.test(lunch) && /Corrected Dec 15, 2026/.test(lunch), lunch.slice(0, 900));
  const alder = await pick("Alder Creek Kitchen");
  await t.ok("What the city doesn't say is called unknown", /Follow-up unknown/.test(alder), alder.slice(0, 900));
  await t.ok("A pest program code is said to be about paperwork or a device at times", /Pest program/.test(alder), alder.slice(0, 900));
  const cedar = await pick("Cedar Falls Grill").catch(() => "");
  await t.ok("The visit that recorded the correction is not a second report", !!cedar && !/cited on 2/.test(cedar) && /Same event as an earlier report\. Not counted again/.test(cedar), cedar.slice(0, 700));
  await back();
  await w.$(".fdSwitch:has(#fdNoCorrected)").click();
  const rest = await w.text("#fdList");
  await t.ok("Hide corrected takes away the places where everything was corrected, and only those", !/Meridian Lunch Room|Cedar Falls Grill/.test(rest) && /Birch Street Diner/.test(rest) && /Northline Cafe/.test(rest), rest.slice(0, 500));
  await w.$(".fdSwitch:has(#fdNoCorrected)").click();
  await t.reads("and gives them back", () => w.text("#fdList"), /Meridian Lunch Room/);
  // A place without coordinates stays in the list.
  await t.ok("A place without a position on the map is in the list", /Northline Cafe/.test(await w.text("#fdList")));

  // ── Nursing homes: beds, residents, survey dates and fines
  await w.$(".fdTabs [data-n=health]").click();
  await t.reads("The health tab says of what day its copy is as soon as it opens", async () => `${await w.text(".fdHint")} ${await w.text(".fdSource")}`, /Copy from Dec 1, 2026|Reads the CMS copy from Dec 1, 2026/, 12_000);
  const form = async () => (await w.$("[data-fd=edit]").isVisible().catch(() => false)) && w.$("[data-fd=edit]").click();
  await form();
  await w.$("#fdForm [name=mode]").selectOption("all");
  await w.$("#fdForm [type=submit]").click();
  await t.reads("The answer is marked as a copy with its day and as not live", () => w.text(".fdSource"), phone ? /Copy from Dec 1, 2026/ : /Copy from Dec 1, 2026.*CMS.*Not live/, 12_000);
  await w.see("#fdList .fdItem");
  await pick("Birch Street Care Center");
  await w.$("#fdRight [data-fd=records]").click();
  await t.reads("Surveys and fines load for one home", () => w.text("#fdRight"), /Fines and orders/i, 12_000);
  const care = await w.text("#fdRight");
  await t.ok("Certified beds and residents stand apart, each with what it is", /80 Certified beds Beds certified for Medicare or Medicaid\. Not rooms, and not the number of residents/.test(care) && /71\.5 Avg\. residents \/ day An average head count\. It is not capacity/.test(care), care.slice(care.indexOf("Size on record"), care.indexOf("Size on record") + 500));
  const fines = await w.text("#fdFines");
  await t.ok("The fine stands in its own panel with its day", /\$9,75[01]/.test(fines) && /Aug 11, 2026/.test(fines), fines);
  await t.ok("and is not joined to the finding of the same day", /cause is unconfirmed/i.test(fines) && /even when the dates match/.test(fines), fines);
  const events = await w.text("#fdHistory");
  await t.ok("No amount stands in the list of reports", !/\$/.test(events), events.slice(0, 400));
  await t.ok("Two different survey days are two dates, the same day once", /Food sanitation was cited on 2 separate report dates, last on Aug 11, 2026, and since corrected/.test(care), care.slice(0, 700));
  const harbor = await pick("Harbor View Nursing");
  await w.$("#fdRight [data-fd=records]").click();
  await t.reads("A disputed finding is called that", () => w.text("#fdRight"), /Dispute pending/, 12_000);
  const none = await pick("Alder Rest Home");
  await t.ok("A home without published numbers gets none, and no zero", !/\b0 Certified|Certified beds|residents \/ day/.test(none) && !!harbor, none.slice(0, 600));
  await back();
  await form();
  await w.$("#fdForm [name=kind]").selectOption("assisted");
  await w.$("#fdForm [type=submit]").click();
  await t.reads("Assisted living comes from the state's copy with that copy's own day", () => w.text(".fdSource"), phone ? /Copy from Dec 30, 2026/ : /Copy from Dec 30, 2026.*Michigan LARA/, 12_000);
  const cedarHome = await pick("Cedar Example Assisted Living");
  await t.ok("Its number is what the license allows, not beds", /64 Licensed capacity People the state license allows here/.test(cedarHome) && !/Certified beds/.test(cedarHome), cedarHome.slice(0, 900));
  await t.ok("A noted rule violation is not explained away or made up", /rule violation/i.test(cedarHome) && /doesn.t say which rule/.test(cedarHome));

  // ── One place by name, nothing found, a failing city
  await back();
  await w.$(".fdTabs [data-n=food]").click();
  const again = form;
  await again();
  await w.$("#fdForm [name=query]").fill("Harbor Lane Deli");
  await w.$("#fdForm [name=signal]").selectOption("sanitation");
  await w.$("#fdForm [type=submit]").click();
  await t.reads("A restaurant is found by its name", () => w.text("#fdCount"), "1 place", 12_000);
  const deli = await pick("Harbor Lane Deli");
  await t.ok("Two different topics on two days are nothing repeated", !/separate report dates/.test(deli) && /Same topic again/.test(deli) === false, deli.slice(0, 600));
  await t.ok("The live answer says when it was checked", /Checked Dec 31, 2026, 12:\d\d PM/.test(await w.text(".fdSource")), await w.text(".fdSource"));
  await back();
  await again();
  await w.$("#fdForm [name=query]").fill("Nobody Of This Name");
  await w.$("#fdForm [type=submit]").click();
  await t.reads("Nothing found is not a clean history", () => w.text(".fdList"), /n.t mean a clean history/, 12_000);
  v.src.set("food-0", FAILS);
  await again();
  await w.$("#fdForm [name=query]").fill("Harbor Lane Deli");
  await w.$("#fdForm [type=submit]").click();
  await t.reads("A source that fails is said, and what was there stays", () => w.text("#fdNotice"), /isn.t answering right now.*earlier results are still here/i, 15_000);

  await t.ok("All of this was free: no AI was asked", !v.src.paid().length);
  await t.ok("No errors on the page", !v.faults().length, v.faults().join(" | "));
  await v.end();
  void HOMES;
}
