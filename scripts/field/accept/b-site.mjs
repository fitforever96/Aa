// The owner's own acceptance table for Autonomous Site Intelligence, row by row, and an address nobody has looked up before.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FAILS, field, ON, sleep, until, visit } from "./stage.mjs";
import { LOT } from "./sources.mjs";

export const engines = ["chromium", "webkit"];
const SWITCHBOARD = "313-745-8040";
/** The records the brief is made from, to compare the screen with. */
const built = (name) => JSON.parse(readFileSync(join(ON, "intelligence", readdirSync(join(ON, "intelligence")).find((f) => f.startsWith(`${name}.`))), "utf8"));
const comma = (n) => n.toLocaleString("en-US");

export default async function run(t, { engine, profile }) {
  const phone = engine === "webkit", v = await visit(profile, { size: phone ? "iphone" : "desktop" });
  t.watch(v.page);
  let w = await field(v, "site");
  const look = async (address) => {
    await w.$("#address").fill(address);
    await w.$("#addressForm button[type=submit]").click();
    await until(async () => (await w.$("#modal[open]").count()) || ((await w.$("#overview h2").count()) && (await w.text("#overview")).includes(address.split(",")[0].replace(/ (St|Ave)$/, ""))));
  };
  const tab = async (name) => (await w.$(`#siteTabs [data-v=${name}]`).click(), w.text("#facts"));
  /** Everything one brief says, on all four tabs. */
  const all = async () => {
    const said = [await w.text("#overview"), await w.text("#summary")];
    for (const k of ["contacts", "walk", "sources", "facts"]) said.push(await tab(k));
    return said.join(" ");
  };
  const sizes = async () => {
    await tab("facts");
    await w.$("[data-a=areas]").first().click();
    const list = await w.f.$$eval("#modal .sizeRow", (rows) => rows.map((r) => ({ label: r.querySelector("b").textContent, size: r.querySelector("strong").textContent, link: r.querySelector("a.cite")?.href ?? "" })));
    const said = await w.text("#modal");
    await w.$("#modal [data-a=close]").first().click();
    return { list, said };
  };

  // ── 8101 Greenfield
  await look("8101 Greenfield, Detroit, MI");
  await t.ok("8101 Greenfield opens the creamery's brief", /C\.F\. Burger Creamery.*8101 Greenfield, Detroit, MI 48228/.test(await w.text("#overview")), await w.text("#overview"));
  const glance = await tab("facts");
  await t.ok("Its overview has the office phone with the page it comes from", /313-584-4040 Site · Creamery office\. glicffa\.com/.test(glance), glance.slice(0, 500));
  const people = await tab("contacts");
  await t.ok("The plant manager is named with the year of the listing and a source", /Tom Angott VP of Manufacturing and Plant Manager \(2023 listing\) · Organization cfburger\.com/.test(people), people.slice(0, 600));
  await t.ok("and nobody is said to be the one who decides", /Confirm each person.s current role and authority/.test(people));
  const refs = await w.f.$$eval("#facts a.cite, #facts a.contactAction", (a) => a.map((x) => x.href));
  await t.ok("Every contact and name leads to an https page", refs.length >= 5 && refs.every((h) => /^(https:|tel:|mailto:)/.test(h)), refs.join(" "));
  const area = await sizes(), numbers = area.list.map((x) => x.size);
  await t.ok("75,482 sq ft stands there as the assessor's floor area", area.list.some((x) => /Assessor floor area/.test(x.label) && x.size === "75,482 sq ft"), JSON.stringify(area.list));
  await t.ok("Floor area, footprint and land are three different numbers, each with its source", area.list.length >= 3 && new Set(numbers).size === area.list.length && /footprint/i.test(area.list[1].label) && /land/i.test(area.list[2].label) && area.list.every((x) => x.link.startsWith("https://")), JSON.stringify(area.list));
  const proof = await tab("sources");
  await t.ok("The permit is there with its number and its date", /alteration permit on December 22/.test(proof) && /BLD2026-01936 services2\.arcgis\.com · Dec 22, 2026/.test(proof), proof.slice(0, 700));
  await t.ok("The brief says from when it is and to check the dates", /captured Dec 31, 2026/.test(proof) && /Check the date of a source/.test(proof), proof.slice(0, 200));
  await w.$("#summary [data-a=call]").click();
  const plan = await w.text("#modal");
  await t.ok("The call plan asks about the contractors' route", /contractor|route/i.test(/Opening question\s*(.*?)\s*Copy question/i.exec(plan)?.[1] ?? ""), plan);
  await w.$("#modal [data-a=close]").first().click();
  await t.ok("None of this asked a source or an AI", v.src.asked.every((a) => a.name === "tile"), v.src.asked.map((a) => a.name).join(" "));
  // A refresh that fails keeps what was there, with its day.
  for (const n of ["parcel", "footprint", "compliance"]) v.src.set(n, FAILS);
  await tab("sources");
  await w.$("#facts [data-a=refresh]").click();
  const told = await until(async () => ((await w.$("#modal[open]").count()) ? `${await w.text("#modal")}` : "") || (await w.$("#facts .warn").count() ? await w.text("#facts .warn") : ""));
  await t.ok("A refresh asks the city", v.src.count("parcel", "footprint", "compliance") === 3, v.src.asked.map((a) => a.name).join(" "));
  await t.ok("One that fails is told as the source not answering", /unavailable|did not answer|didn.t answer|isn.t answering/i.test(told), told);
  await t.ok("and never as a wrong address or as no match", !!told && !/no confirmed match|check the city, street|no exact/i.test(told), told);
  if (await w.$("#modal[open]").count()) await w.$("#modal [data-a=close]").first().click();
  const after = await tab("sources"), still = await sizes();
  await t.ok("Then the sizes are still there, with the day they are from", still.list.some((x) => x.size === "75,482 sq ft") && /captured Dec 31, 2026/.test(after), `${JSON.stringify(still.list)} ${after.slice(0, 300)}`);
  for (const n of ["parcel", "footprint", "compliance"]) v.src.set(n);

  // ── 3990 John R: several businesses at one address
  await look("3990 John R St, Detroit, MI");
  const who = await w.f.$$eval("#modal [data-a=pickOccupant] strong", (b) => b.map((x) => x.textContent));
  await t.ok("3990 John R asks which business is meant: the hospital or a restaurant", who.some((n) => /hospital/i.test(n)) && who.some((n) => /donuts|cafe/i.test(n)), who.join(" | ") || (await w.text("#overview")));
  for (const [i, name] of who.entries()) {
    if (i) await look("3990 John R St, Detroit, MI");
    await w.$("#modal [data-a=pickOccupant]").nth(i).click();
    await w.gone("#modal[open]");
    const said = await all(), hospital = /hospital/i.test(name), has = said.includes(SWITCHBOARD) || said.replace(/\D/g, "").includes(SWITCHBOARD.replace(/\D/g, ""));
    if (!hospital) await t.ok(`${name}: the hospital's switchboard is nowhere in its brief`, !has && !/switchboard/i.test(said), said.slice(0, 700));
    else if (/DMC/.test(name)) await t.ok(`${name}: its switchboard is in its own brief`, has && /Hospital switchboard/.test(said), said.slice(0, 500));
    const sum = await w.text("#overview");
    await t.ok(`${name}: the brief carries this name and says how many others are at the address`, sum.toLowerCase().includes(name.toLowerCase()) && /\d+ other business(es)? at this address/.test(sum), sum);
  }

  // ── 2401 20th: the building there was taken down
  await look("2401 20th St, Detroit, MI");
  const arena = await all(), old = built("parcels")["det-permit-BLD2026-00958"]?.areaRecords?.floorSqft;
  await t.ok("2401 20th shows the stadium, its people and a question about the project", /AlumniFi Field/.test(arena) && /Evan Lewandowski Stadium project manager/.test(arena) && /Align the two operators/.test(arena), arena.slice(0, 500));
  await t.ok("It says that the building before was removed", /previous building removed/i.test(arena) && /demolition/i.test(arena));
  const gone = await sizes();
  await t.ok("No floor area and no footprint is given for it, only the land", gone.list.length === 1 && /land/i.test(gone.list[0].label), JSON.stringify(gone.list));
  if (old) await t.ok(`The size of the old building (${comma(old)}) is nowhere`, !arena.includes(comma(old)) && !gone.said.includes(comma(old)));
  await w.$("#summary [data-a=call]").click();
  await t.ok("The call plan gives no size of the old building either", /floor area unconfirmed/i.test(await w.text("#modal")), await w.text("#modal"));
  await w.$("#modal [data-a=close]").first().click();

  // ── 4617 W Fort: published space and assessor area apart, and only through the address
  await look("4617 W Fort St, Detroit, MI");
  const two = await sizes();
  await t.ok("4617 W Fort keeps the published plant space and the assessor's area apart", two.list.some((x) => x.size === "50,000 sq ft" && /plant|tenant|space/i.test(x.label)) && two.list.some((x) => x.size === "145,822 sq ft" && /assessor|building/i.test(x.label)), JSON.stringify(two.list));
  await t.ok("Neither of the two is offered as the area to service", /which part gets service/.test(two.said), two.said);
  w = await field(v, "radar");
  await w.$("#filter").fill("4617 W Fort");
  await sleep(500);
  await t.ok("The Radar's 90 days leave the older announcement out", !(await w.$("#leads .lead").count()) && /Nothing here with these words/.test(await w.text("#leads")), await w.text("#leads"));
  await t.ok("and offer to look the address up instead", (await w.$("#further [data-a=lookAddress]").count()) === 1, await w.text("#further"));
  await w.$("#filter").fill("4617 W Fort St, Detroit, MI");
  await w.$("#further [data-a=lookAddress]").click();
  await w.see("#overview h2");
  await t.ok("which opens the same brief", /Grounded/.test(await w.text("#overview")), await w.text("#overview"));

  // ── An address outside the directory
  await look(`${LOT.address}, Detroit, MI`);
  const fresh = await all(), mine = await sizes();
  await t.ok("A new address shows exactly what the assessor lists", mine.list.some((x) => /assessor floor area/i.test(x.label) && x.size === `${comma(LOT.floor)} sq ft`) && mine.list.some((x) => /land/i.test(x.label) && x.size === `${comma(LOT.land)} sq ft`), JSON.stringify(mine.list));
  await t.ok("and the outline's size apart, as an estimate", mine.list.some((x) => /footprint/i.test(x.label) && /^≈/.test(x.size)), JSON.stringify(mine.list));
  await t.ok("Nobody has published a contact, and the brief says so and names a role", /No published phone, inbox or page is on record yet/.test(fresh) && /No name is confirmed\. Ask for the role/.test(fresh) && !/tel:|\(\d{3}\)|\b\d{3}-\d{3}-\d{4}\b/.test(fresh), fresh.slice(0, 700));
  await t.ok("It says when it was looked up", /Checked Dec 31, 2026/.test(fresh), fresh.slice(-600));
  await t.ok("It asked the city three times and nobody else", v.src.count("parcel", "footprint", "compliance") - 3 === 3 && !v.src.paid().length, v.src.asked.map((a) => a.name).filter((n) => n !== "tile").join(" "));
  // A slow answer that is cancelled leaves the brief that was there.
  let let_go;
  const slow = new Promise((r) => (let_go = r));
  v.src.set("compliance", () => slow.then(() => ({ features: [] })));
  await w.$("#address").fill("555 Example Ave, Detroit, MI");
  await w.$("#addressForm button[type=submit]").click();
  await t.reads("A search that takes long says what it is doing", () => w.text("#doing"), /Asking Detroit.s property records about 555 Example Ave/);
  await t.ok("and the suggestions are out of its way", await w.gone("#hits", 1500), "the list of suggestions lies over the progress line");
  if (await w.$("#hits").isVisible()) await w.$("#address").press("Escape");
  await w.$("#doing [data-a=stopLookup]").click();
  await t.ok("Cancelled, it is gone and the brief before stays", (await w.gone("#doing", 3000)) && (await w.text("#overview h2")).includes(LOT.address), await w.text("#overview"));
  let_go();
  v.src.set("compliance");
  await sleep(400);
  await t.ok("and the late answer changes nothing", (await w.text("#overview h2")).includes(LOT.address) && !(await w.$("#modal[open]").count()));
  await w.$("#address").fill("555 Example Ave, Detroit, MI");
  await w.$("#addressForm button[type=submit]").click();
  await t.reads("An address the city doesn't list is no match, not a guess", () => w.text("#modal"), /No confirmed match/);
  await w.$("#modal [data-a=close]").last().click();
  // A record for another address is not taken for this one.
  v.src.set("parcel", () => ({ features: [{ attributes: { address: "999 OTHER RD", parcel_number: "09000999.", total_floor_area: 77777, total_acreage: 1 }, geometry: null }] }));
  await w.$("#address").fill("555 Example Ave, Detroit, MI");
  await w.$("#addressForm button[type=submit]").click();
  await w.see("#modal[open]");
  await t.ok("A record of another address is refused with its size", /No confirmed match/.test(await w.text("#modal")) && !/77,777/.test(await w.text("body")), await w.text("#modal"));
  await w.$("#modal [data-a=close]").last().click();
  v.src.set("parcel");

  // ── A name instead of an address: the agency is asked, and its answer is seen where it was asked
  await w.$("#address").fill("Birch Street Diner");
  await w.$("#hits [data-a=lookAgency]").click();
  await t.reads("Asked by name, the agency's answer appears under the field", () => w.text("#hits"), /Found at the agency Birch Street Diner/i, 8000);
  if (!(await w.$("#hits").isVisible())) await w.$("#address").click();
  await w.$("#hits [data-a=openHit]").first().click();
  await t.reads("and opens as a brief with its report history", async () => `${await w.text("#overview")} ${await w.text("#summary")}`, /Birch Street Diner.*218 Birch St.*Agency history/i);

  // ── Beyond Detroit
  await look("120 Example Avenue, Ann Arbor, MI 48104");
  const away = await all();
  await t.ok("An address elsewhere is placed by the Census and says that this proves no building", /120 EXAMPLE AVE, ANN ARBOR, MI 48104/i.test(away) && /approximate street location/.test(away), away.slice(0, 900));
  await t.ok("Its floor area stays unknown", /Floor area unconfirmed|Building floor area Not on record/.test(away) && !(await sizes()).list.length);
  v.src.set("census", () => ({ result: { addressMatches: [{ matchedAddress: "120 EXAMPLE AVE, YPSILANTI, MI, 48197", coordinates: { x: -83.61, y: 42.24 } }] } }));
  await w.$("#address").fill("121 Example Avenue, Ann Arbor, MI 48104");
  await w.$("#addressForm button[type=submit]").click();
  await t.reads("The Census naming another city is no match", () => w.text("#modal"), /No confirmed match.*did not confirm/);
  await w.$("#modal [data-a=close]").last().click();
  v.src.set("census", () => { throw Error("down"); });
  await w.$("#address").fill("122 Example Avenue, Ann Arbor, MI 48104");
  await w.$("#addressForm button[type=submit]").click();
  await t.reads("The Census not answering is said as such, not as no match", async () => (await w.text("#modal")).replace(/^No confirmed match.*/i, "NO MATCH"), /did not answer|isn.t answering|didn.t answer/i, 20_000);

  await t.ok("No errors on the page", !v.faults().length, v.faults().join(" | "));
  await v.end();
}
