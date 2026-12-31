// The guide: every symbol explained in words, seven stops that can be walked with a mouse, a finger or the keyboard, and the rep's own work as it was afterwards.
import { arg, field, sleep, stored, until, visit } from "./stage.mjs";

export const engines = ["chromium", "webkit"];
const KEY = ["85–100, high priority", "70–84, next group", "Below 70", "Your selection", "Several close together", "Saved", "New or changed", "Place with agency reports", "Approximate location", "No map position", "Parcel, the orange line", "Building footprint, the blue area", "Orbit", "Plan", "Aerial", "Approximate address"];
const BRIEF = ["On record", "Inferred", "Verify on site", "Captured or scanned", "Data sources", "Site or organization", "Possible decision makers", "A fresh brief", "Your observations"];
const STOPS = ["Find a business", "Decide why to call", "Orient yourself", "Check the square footage", "Find a way in", "Plan the walkthrough", "Verify the evidence"];

export default async function run(t, { engine, profile }) {
  const only = arg("only");
  for (const size of (engine === "webkit" ? ["iphone"] : ["desktop", "iphone", "ipad"]).filter((s) => !only || s === only)) {
    const touch = size !== "desktop", v = await visit(profile, { size });
    t.watch(v.page);
    let w = await field(v, "radar");
    const press = async (q) => (touch ? w.$(q).first().tap() : w.$(q).first().click());

    // ── The rep's own state on the Radar and at a site
    await press("[data-a=filters]");
    await w.$("#kind").selectOption("construction");
    await press("#filters [type=submit]");
    await until(() => w.$("#leads .lead").count(), (n) => n > 5);
    await press("#leads .lead:nth-child(3) .rowBtn");
    await press("#detail [data-a=brief]");
    await w.see("#overview h2");
    await press("#siteTabs [data-v=walk]");
    await w.$("#facts [data-step='1']").check({ force: true });
    await w.$("#observations").fill("My own note, half written");
    if (touch) await w.f.evaluate(() => document.activeElement?.blur());
    await w.f.evaluate(() => { const f = document.querySelector("#facts"); f.scrollTop = 120; });
    await sleep(200);
    const state = () =>
      w.f.evaluate(() => {
        const r = FieldWorkspace.radar.state, s = FieldWorkspace.site.state, page = document.scrollingElement.scrollTop;
        return JSON.stringify({ view: document.documentElement.dataset.view, area: r.area, period: r.period, query: r.query, category: r.category, type: r.type, tab: r.tab, lens: r.lens, focus: r.focus, layer: r.layer, selected: r.selected, shown: r.shown.length, scroll: Math.round(r.scroll), camera: r.camera && [r.camera.x, r.camera.y, r.camera.z].map((n) => +(+n).toFixed(4)), site: s.focus?.id, siteTab: s.tab, mode: s.mode, note: document.querySelector("#observations")?.value ?? "", done: [...document.querySelectorAll("#facts [data-step]")].map((c) => c.checked).join(), facts: Math.round(document.querySelector("#facts")?.scrollTop ?? 0), page: Math.round(page) });
      });
    const asked = () => v.src.asked.filter((a) => a.name !== "tile").length;
    const shelves = async () => JSON.stringify((await stored(v.page, "meta")).filter((r) => /^field/.test(r.key)));

    // ── The key
    const before = await state(), n = asked(), kept = await shelves();
    await press("[data-a=guide]");
    const map = await w.text("#modal");
    await t.ok(`The map key explains every symbol in words (${size})`, KEY.every((k) => map.includes(k)), KEY.filter((k) => !map.includes(k)).join(", "));
    const drawn = await w.f.$$eval("#modal .guidePart:not([hidden]) .keyLine", (l) => l.map((x) => ({ says: x.querySelector("b").textContent, sign: !!x.querySelector("canvas, svg, i"), word: x.querySelector("p").textContent.length > 10 })));
    await t.ok(`and shows each next to its words, not only by its color (${size})`, drawn.length === KEY.length && drawn.every((x) => x.sign && x.word), JSON.stringify(drawn.filter((x) => !x.sign || !x.word)));
    await press("#modal [data-a=guidePart][data-v=brief]");
    const brief = await w.text("#modal");
    await t.ok(`Reading a brief explains record, estimate, open question, dates, contacts and notes (${size})`, BRIEF.every((k) => brief.includes(k)), BRIEF.filter((k) => !brief.includes(k)).join(", "));
    const fits = await w.f.evaluate(() => { const m = document.querySelector("#modal"), r = m.getBoundingClientRect(); return m.scrollWidth <= m.clientWidth + 1 && r.left >= 0 && r.right <= innerWidth + 1; });
    await t.ok(`The guide fits the screen (${size})`, fits);

    // ── Seven stops
    const stop = () =>
      w.f.evaluate(() => {
        const c = document.querySelector(".tourCard"), s = document.querySelector(".spot"), el = document.querySelector(".tourTarget");
        if (!c) return null;
        const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, card = box(c), spot = s && box(s), at = el && box(el);
        const over = at ? Math.max(0, Math.min(card.r, at.r) - Math.max(card.l, at.l)) * Math.max(0, Math.min(card.b, at.b) - Math.max(card.t, at.t)) : 0, seen = at ? Math.max(0, Math.min(innerWidth, at.r) - Math.max(0, at.l)) * Math.max(0, Math.min(innerHeight, at.b) - Math.max(0, at.t)) : 0;
        return { title: c.querySelector("h2").textContent, nth: c.querySelector(".caps").textContent, inside: card.l >= 0 && card.t >= 0 && card.r <= innerWidth + 1 && card.b <= innerHeight + 1, target: !!at && at.w > 0 && at.h > 0, seen: Math.round(seen), covered: seen ? +(over / seen).toFixed(2) : 1, clipped: c.scrollHeight > c.clientHeight + 1, focus: c.contains(document.activeElement) };
      });
    const next = async (how) => (how === "keys" ? v.page.keyboard.press("ArrowRight") : press(".tourCard [data-a=nextTour]"));
    const walk = async (how) => {
      const seen = [];
      for (let i = 0; i < 7; i++) {
        const s = await until(stop, (x) => x?.title === STOPS[i], 4000);
        await sleep(450);
        seen.push(await stop());
        if (s?.title !== STOPS[i]) break;
        if (i < 6) await next(how);
      }
      return seen;
    };
    await press("#modal [data-a=startTour]");
    const first = await walk(touch ? "touch" : "mouse");
    await t.ok(`Seven stops in the right order, each with its number (${size})`, first.map((s) => s?.title).join() === STOPS.join() && first.every((s, i) => s.nth.includes(`${i + 1} of 7`)), first.map((s) => s?.title).join(", "));
    await t.ok(`Every stop points at a control that is there (${size})`, first.every((s) => s?.target && s.seen > 400), JSON.stringify(first.map((s) => [s?.title, s?.target, s?.seen])));
    await t.ok(`The card is always on the screen, never cut off (${size})`, first.every((s) => s?.inside && !s.clipped), JSON.stringify(first.map((s) => [s?.title, s?.inside, s?.clipped])));
    await t.ok(`and never hides what it speaks of (${size})`, first.every((s) => s?.covered < 0.5), JSON.stringify(first.map((s) => [s?.title, s?.covered])));
    // Back, and out in the middle.
    await press(".tourCard [data-a=prevTour]");
    await t.reads(`Back goes back (${size})`, async () => (await stop())?.title, STOPS[5]);
    if (touch) await press(".tourCard [data-a=endTour]");
    else await v.page.keyboard.press("Escape");
    await t.ok(`${touch ? "The cross" : "Escape"} ends it (${size})`, await until(async () => !(await stop()), Boolean, 4000));
    await sleep(400);
    const after = await state();
    await t.ok(`Everything is as it was: territory, filter, choice, map, site, tab, note, checkmarks, scroll (${size})`, after === before, `${before} → ${after}`);
    await t.ok(`The keyboard is back at Guide (${size})`, await w.f.evaluate(() => document.activeElement?.dataset.a === "guide"), await w.f.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
    await t.ok(`The tour asked nobody for anything and kept nothing (${size})`, asked() === n && (await shelves()) === kept && !v.src.paid().length, `${asked() - n} requests`);

    // ── Once more, from the Radar, with the keyboard, to the end
    await w.tab("radar");
    await sleep(500);
    const radar = await state();
    await press("[data-a=guide]");
    await press("#modal [data-a=startTour]");
    const second = await walk("keys");
    await t.ok(`It can be walked again with the arrow keys (${size})`, second.length === 7 && second.every((s, i) => s?.title === STOPS[i]), second.map((s) => s?.title).join(", "));
    await t.ok(`The keyboard stays inside the card (${size})`, second.every((s) => s?.focus));
    await press(".tourCard .primary");
    await until(async () => !(await stop()));
    await sleep(500);
    const back = await state();
    await t.ok(`Finish leads back to the Radar with the same filter, choice and map (${size})`, back === radar, `${radar} → ${back}`);

    // ── The short walkthrough of the report desk
    await w.tab("field");
    // The desk fills itself when it opens. The walkthrough is compared once that is over.
    let last = "";
    await until(async () => { const now = `${await w.text("#fdFrom")} ${await w.text("#fdCount")} ${await w.text(".fdToday")}`, same = now === last; last = now; await sleep(700); return same && /Detroit as of.*CMS copy/.test(now) && /contracts end/.test(now); }, Boolean, 25_000);
    const desk = async () => `${await w.text("#fdCount")} ${await w.text(".fdTabs [aria-pressed=true]")} ${await w.text("#fdFilters [aria-pressed=true]")} ${await w.text("#fdFrom")}`, was = await desk(), had = asked();
    if (await w.$(".fdTools [data-fd=tour]").isVisible()) await press(".fdTools [data-fd=tour]");
    else (await press(".fdMenu"), await press("#fdSheet [data-fd=tour]"));
    const said = [];
    for (let i = 0; i < 5; i++) {
      await until(() => w.text(".fdTour .num"), (x) => x.startsWith(`${i + 1} of 5`), 4000);
      await sleep(250);
      said.push(await w.f.evaluate(() => { const c = document.querySelector(".fdTour"), r = c?.getBoundingClientRect(), lit = document.querySelector(".fdLit")?.getBoundingClientRect(); return c && { title: c.querySelector("h2").textContent, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, lit: !!lit && lit.width > 0 && lit.bottom > 0 && lit.top < innerHeight }; }));
      if (i < 4) await press(".fdTour .primary");
    }
    await t.ok(`The desk's own walkthrough has five stops, all on the screen (${size})`, said.length === 5 && new Set(said.map((s) => s?.title)).size === 5 && said.every((s) => s?.inside && s.lit), JSON.stringify(said));
    if (touch) await press(".fdTour [data-t=end]");
    else await v.page.keyboard.press("Escape");
    await sleep(400);
    await t.ok(`Afterwards the desk is as it was, and nobody was asked (${size})`, (await desk()) === was && asked() === had && !(await w.$(".fdTour").count()), `${was} → ${await desk()}`);
    await t.ok(`No errors on the page (${size})`, !v.faults().length, v.faults().join(" | "));
    await v.end();
  }
}
