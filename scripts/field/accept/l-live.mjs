// The real public sources, asked once through the interface: a scan, one restaurant, one nursing home, contracts that end, one address. No AI, no key.
// It prints what it saw. The names are public records and belong in the report folder, not in the code.
import { writeFileSync } from "node:fs";
import { inside, OUT, sleep, until } from "./stage.mjs";

const AI = /(?:^|\.)(?:anthropic|openai)\.com$/;

export default async function run(t, { profile }) {
  const paid = [], hosts = new Map();
  const s = await profile({
    outside: async (route, q) => {
      const { hostname, protocol } = new URL(q.url());
      if (AI.test(hostname)) return paid.push(q.url()), route.abort();
      if (/^https?:$/.test(protocol)) hosts.set(hostname, (hosts.get(hostname) ?? 0) + 1);
      return route.continue();
    },
  });
  s.ctx.setDefaultTimeout(30_000);
  const page = await s.page(), said = {};
  t.watch(page);
  const open = async (view) => (await page.goto(`${s.base}/field?view=${view}`), inside(page, view));

  // ── A scan of Detroit
  let w = await open("radar");
  await w.$(".head [data-a=scan]").click();
  const scan = await until(() => w.text("#scan"), (x) => /records? from|No source answered|Nothing listed/.test(x), 90_000);
  said.scan = `${scan} · ${await w.text("#scope")}`;
  await t.ok("A scan of Detroit brings records of every free source", /\d+ records from [34] sources/.test(scan), scan);
  await t.ok("The list says when it was scanned", /Scanned \w+ \d+, \d+:\d\d/.test(await w.text("#scope")), await w.text("#scope"));
  const first = await w.f.$$eval("#leads .lead", (l) => l.length);
  await t.ok("The scanned list has sites, each with a source", first > 20 && (await w.$("#detail [data-a=record]").count()) > 0, first);
  await w.$("#detail [data-a=record]").first().click();
  const link = await w.f.$eval("#modal .sources a", (a) => a.href);
  await t.ok("The source opens at the agency itself", /^https:\/\/(?:services2\.arcgis\.com|sam\.gov|[\w.-]+\.gov)\//.test(link), link);
  await w.$("#modal [data-a=close]").first().click();

  // ── Repeated sanitation, and one restaurant by its name
  await w.tab("field");
  await until(async () => /Detroit as of/.test(await w.text("#fdFrom")) || (await w.$("[data-fd=live]").count()), Boolean, 60_000);
  said.repeats = await w.text(".fdLeadLine");
  await t.ok("The city answers how many places repeat a sanitation topic", /^[\d,]+ places in Detroit/.test(said.repeats), said.repeats);
  const name = (await w.text("#fdList .fdItem.is-site strong")) || (await w.text("#fdList .fdItem strong"));
  await w.$(".fdTabs [data-n=food]").click();
  await sleep(800);
  if (await w.$("[data-fd=edit]").isVisible().catch(() => false)) await w.$("[data-fd=edit]").click();
  await w.$("#fdForm [name=query]").fill(name.replace(/[^\w .&'-]/g, " ").trim());
  await w.$("#fdForm [type=submit]").click();
  await until(() => w.text(".fdSource"), (x) => /Checked/.test(x) && x.toLowerCase().includes(name.toLowerCase().slice(0, 8)), 60_000);
  said.restaurant = `${name}: ${await w.text("#fdCount")}, ${await w.text("#fdRight .fdWhyCard p")} · ${await w.text(".fdSource")}`;
  await t.ok("One restaurant is found by its name with its history", /^[1-9]\d* places?$/.test(await w.text("#fdCount")) && /cited|Inspected|history|No finding/i.test(await w.text("#fdRight")), said.restaurant);

  // ── One nursing home from the copy
  await w.$(".fdTabs [data-n=health]").click();
  await until(() => w.text(".fdSource"), (x) => /Copy from/.test(x), 30_000);
  await w.$("#fdList .fdItem").first().click();
  await w.$("#fdRight [data-fd=records]").click();
  await until(() => w.text("#fdRight"), (x) => /Loaded/.test(x), 30_000);
  said.nursing = `${await w.text("#fdRight h2")}: ${await w.text("#fdRight .fdWhyCard p")} · ${await w.text("#fdSize")} · ${await w.text(".fdSource")}`;
  await t.ok("One nursing home has its surveys, its beds and the day of the copy", /Certified beds/.test(said.nursing) && /Copy from \w+ \d+, \d{4}/.test(said.nursing), said.nursing);

  // ── Contracts that end in Michigan, and federal notices
  await w.$(".fdTabs [data-n=bids]").click();
  await until(() => w.text(".fdSource"), (x) => /Copy from|Checked/.test(x), 30_000);
  said.notices = `${await w.text("#fdFilters")} · ${await w.text(".fdSource")}`;
  await t.ok("Federal notices come from a copy that says its day", /Copy from \w+ \d+, \d{4}/.test(said.notices), said.notices);
  await w.$(".fdBidSwitch [data-n=renewals]").click();
  await until(() => w.$("#fdList .fdItem").count(), (n) => n > 0, 90_000);
  said.contracts = `${await w.text("#fdCount")}, first: ${await w.text("#fdList .fdItem")} · ${await w.text(".fdSource")}`;
  await t.ok("Contracts that end are listed with holder and day", /^[1-9]\d* contracts?/.test(said.contracts) && /until \w+ \d+, \d{4}/.test(said.contracts), said.contracts);

  // ── One address nobody has prepared: the first permit of the scan that isn't in the captured records
  w = await open("radar");
  const fresh = await w.f.evaluate(() => { const known = new Set([...Object.keys(Cadastre), ...PSDirectory.map((d) => d.id)]); return FieldWorkspace.radar.state.list.find((l) => l.category === "construction" && l.address && !known.has(l.id))?.address ?? FieldWorkspace.radar.state.list.find((l) => l.address)?.address; });
  w = await open("site");
  await w.$("#address").fill(fresh);
  await w.$("#addressForm button[type=submit]").click();
  await until(async () => (await w.$("#overview h2").count()) || (await w.$("#modal[open]").count()), Boolean, 60_000);
  await w.gone("#doing", 60_000);
  await sleep(500);
  said.address = `${await w.text("#overview")} · ${await w.text("#facts .sizes")}`;
  await t.ok("An address nobody prepared gets its parcel or says what is missing", /sq ft|Not on record/.test(said.address), said.address);

  await t.ok("No AI was asked", !paid.length, paid.join());
  await t.ok("No errors on the page", !s.errors.filter((e) => !/service ?worker.*sandboxed/i.test(e)).length, s.errors.join(" | "));
  said.requests = Object.fromEntries(hosts);
  writeFileSync(`${OUT}/l-live.json`, JSON.stringify({ at: new Date().toISOString(), ...said }, null, 1));
  for (const [k, x] of Object.entries(said)) console.log(`  ${k}: ${typeof x === "string" ? x.slice(0, 420) : JSON.stringify(x)}`);
  await s.ctx.close();
}
