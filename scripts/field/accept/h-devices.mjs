// Every screen on every device: nothing cut off, nothing under something else, everything big enough for a finger, one thing that scrolls, and the paper.
import { writeFileSync } from "node:fs";
import { arg, field, OUT, SIZES, sleep, until, visit } from "./stage.mjs";

export const engines = ["chromium", "webkit"];

/**
 * What a person would notice on this screen: a sideways scroll, words cut off, a button under another thing, one too small for a finger.
 * Things inside something that scrolls are only judged while they are in sight.
 */
const judge = (touch) => {
  const out = [], W = innerWidth, H = innerHeight, root = document.querySelector("dialog[open]") ?? document.body;
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}.${String(e.className?.baseVal ?? e.className).split(" ").slice(0, 2).join(".")} "${(e.getAttribute("aria-label") || e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 34)}"`;
  if (document.documentElement.scrollWidth > W + 1) out.push(`the page is ${document.documentElement.scrollWidth - W} px wider than the screen`);
  const seen = (e) => {
    const r = e.getBoundingClientRect();
    let box = { l: r.left, t: r.top, r: r.right, b: r.bottom };
    for (let p = e.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(s.overflow + s.overflowX + s.overflowY)) {
        const q = p.getBoundingClientRect();
        box = { l: Math.max(box.l, q.left), t: Math.max(box.t, q.top), r: Math.min(box.r, q.right), b: Math.min(box.b, q.bottom) };
      }
    }
    box = { l: Math.max(0, box.l), t: Math.max(0, box.t), r: Math.min(W, box.r), b: Math.min(H, box.b) };
    return { r, box, share: r.width && r.height ? (Math.max(0, box.r - box.l) * Math.max(0, box.b - box.t)) / (r.width * r.height) : 0 };
  };
  for (const e of root.querySelectorAll("button, a[href], input, select, textarea, summary, [role=button]")) {
    const s = getComputedStyle(e);
    if (e.disabled || s.visibility === "hidden" || s.display === "none" || +s.opacity === 0 || !e.getClientRects().length || e.closest("[inert], [hidden], .psGeoPins")) continue;
    const { r, box, share } = seen(e);
    if (share < 0.98) continue;
    if (r.left < -1 || r.right > W + 1) out.push(`off the screen: ${name(e)}`);
    // Whoever is hit in the middle has to be this one, or part of it.
    const x = (box.l + box.r) / 2, y = (box.t + box.b) / 2, at = document.elementFromPoint(x, y);
    if (at && !e.contains(at) && !at.contains(e) && !(e.closest("label") && e.closest("label").contains(at))) out.push(`${name(e)} lies under ${name(at)}`);
    if (!touch) continue;
    // A checkbox is as large as its label. A link inside a sentence can't be larger than the sentence.
    const big = (e.matches("input[type=checkbox], input[type=radio]") ? e.closest("label") : null) ?? e, q = big.getBoundingClientRect();
    if ((e.matches("a") && s.display === "inline") || (q.height >= 43.5 && q.width >= 43.5)) continue;
    // The room around it counts where a finger still hits it.
    const hits = (dx, dy) => { const h = document.elementFromPoint(x + dx, y + dy); return h && (e.contains(h) || big.contains(h)); };
    const tall = q.height >= 43.5 || (hits(0, -21) && hits(0, 21)), wide = q.width >= 43.5 || (hits(-21, 0) && hits(21, 0));
    if (!tall || !wide) out.push(`small for a finger, ${Math.round(q.width)} × ${Math.round(q.height)}: ${name(e)}`);
  }
  // Words that end in the middle, without three dots.
  for (const e of root.querySelectorAll("h1, h2, h3, b, strong, span, p, small, em, dt, dd, button, a, label")) {
    const s = getComputedStyle(e);
    if (!e.textContent.trim() || s.visibility === "hidden" || s.display === "none" || s.display === "inline" || e.closest("[hidden], .sr, .sr-only, .psGeo")) continue;
    if (/(hidden|clip)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && s.textOverflow !== "ellipsis" && s.webkitLineClamp === "none" && e.clientWidth > 2) out.push(`cut off: ${name(e)}`);
  }
  // The hint in an empty field is words too.
  const pen = document.createElement("canvas").getContext("2d");
  for (const e of root.querySelectorAll("input[placeholder]")) {
    // Not clientWidth: a search field's leaves the padding out already. Both browsers keep about 18 px of it for the button that clears it.
    const s = getComputedStyle(e), { r, share } = seen(e), room = r.width - ["borderLeftWidth", "borderRightWidth", "paddingLeft", "paddingRight"].reduce((n, k) => n + parseFloat(s[k]), 0) - (e.type === "search" ? 18 : 0);
    if (e.value || s.visibility === "hidden" || room < 3 || share < 0.98) continue;
    pen.font = s.font;
    const needs = pen.measureText(e.placeholder).width;
    if (needs > room + 1) out.push(`cut off: the hint in #${e.id} "${e.placeholder}" needs ${Math.round(needs)} px and has ${Math.round(room)}`);
  }
  return [...new Set(out)];
};
/** Things that can be scrolled up and down inside something else that can: what a finger gets lost in. */
const scrolls = () =>
  [...document.querySelectorAll("*")]
    .filter((e) => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 40 && e.getClientRects().length && s.visibility !== "hidden" && !e.closest("dialog:not([open])"); })
    .filter((e, _, all) => all.some((x) => x !== e && x.contains(e)) && !e.matches("textarea"))
    .map((e) => `${e.tagName.toLowerCase()}#${e.id}.${String(e.className).split(" ")[0]}`);

export default async function run(t, { engine, profile }) {
  SIZES["small iphone"] = { ...SIZES.iphone, viewport: { width: 320, height: 568 }, screen: { width: 320, height: 568 } };
  const only = arg("only"), sizes = Object.keys(SIZES).filter((s) => (only ? only.split(",").includes(s) : engine === "chromium" || /iphone|ipad/.test(s)));
  for (const size of sizes) {
    const touch = !!SIZES[size].hasTouch, phone = /iphone/.test(size), v = await visit(profile, { size });
    t.watch(v.page);
    const found = [], tap = async (q) => (touch ? w.$(q).first().tap() : w.$(q).first().click());
    let w = await field(v, "radar");
    const screen = async (name) => {
      await sleep(300);
      await v.page.screenshot({ path: `${OUT}/h-${engine}-${size.replace(/ /g, "-")}-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
      for (const x of await w.f.evaluate(judge, touch)) found.push(`${name}: ${x}`);
      for (const x of await w.f.evaluate(scrolls)) found.push(`${name}: a scroll inside a scroll: ${x}`);
      const outer = await v.page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, zoom: visualViewport.scale, tall: document.documentElement.scrollHeight - innerHeight }));
      if (outer.wide > 1 || outer.tall > 1) found.push(`${name}: the app around it scrolls by ${outer.wide} × ${outer.tall}`);
      if (outer.zoom !== 1) found.push(`${name}: the page is zoomed to ${outer.zoom}`);
    };
    const close = async () => (await w.$("#modal[open]").count()) && (await w.$("#modal [data-a=close]").first().click(), sleep(150));
    const back = async () => (await w.$(".fdBack").isVisible().catch(() => false)) && w.$(".fdBack").click();

    // ── Every screen of the three tools
    await screen("radar");
    const day = await w.f.evaluate(() => { const e = [...document.querySelectorAll("#scope, #scopeShort")].find((x) => { const r = x.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(x).visibility !== "hidden"; }); return e?.textContent ?? ""; });
    await t.ok(`The Radar says from what day its list is (${size})`, /captured Dec 31, 2026/i.test(day), day || "no day on the screen");
    for (const [name, open] of [["filters", "[data-a=filters]"], ["settings", ".head [data-a=settings]"], ["data sources", "[data-a=status]"], ["guide", "[data-a=guide]"], ["how ranking works", "#foot [data-a=score]"]]) {
      if (!(await w.$(open).first().isVisible().catch(() => false))) continue;
      await tap(open);
      await screen(name);
      await close();
    }
    await tap("#tabs [data-v=reports]");
    await until(() => w.$("#leads .lead.place").count());
    await screen("radar reports");
    await tap("#tabs [data-v=all]");
    await w.$("#leads .lead .rowBtn").nth(1)[touch ? "tap" : "click"]();
    await sleep(400);
    await screen("radar chosen");
    await w.$("#detail [data-a=brief]").first().click();
    await w.see("#overview h2");
    for (const k of ["facts", "contacts", "walk", "sources"]) {
      await w.$(`#siteTabs [data-v=${k}]`).click();
      await screen(`site ${k}`);
    }
    await w.$("#siteTabs [data-v=facts]").click();
    await w.$("[data-a=areas]").first().click();
    await screen("square footage");
    await close();
    await w.tab("field");
    await until(() => w.text("#fdFrom"), (x) => /Detroit as of/.test(x), 20_000);
    await sleep(1500);
    await screen("desk review list");
    await w.$("#fdList .fdItem").nth(1).click();
    await screen("desk place");
    await back();
    for (const k of ["food", "health", "property", "bids", "discover", "watch"]) {
      await w.$(`.fdTabs [data-n=${k}]`).click();
      await sleep(900);
      await screen(`desk ${k}`);
      if (k !== "bids") continue;
      await w.$("#fdList .fdItem").first().click();
      await screen("desk notice");
      await w.$("#fdRight [data-fd=review]").click();
      await screen("desk review bid");
      await w.$("#fdSheet [data-fd=closesheet]").first().click();
      await back();
      await w.$(".fdBidSwitch [data-n=renewals]").click();
      await w.see("#fdList .fdItem");
      await screen("desk renewals");
      await w.$("#fdList .fdItem").first().click();
      await screen("desk contract");
      await back();
      await w.$(".fdBidSwitch [data-n=portals]").click();
      await screen("desk portals");
    }
    writeFileSync(`${OUT}/h-${engine}-${size.replace(/ /g, "-")}.txt`, found.join("\n"));
    const kinds = { "Nothing is wider than the screen, and nothing lies off it": /wider than|off the screen|app around it scrolls|zoomed/, "Nothing lies under something else": /lies under/, "No word is cut off": /cut off/, "Nothing scrolls inside something that scrolls": /scroll inside a scroll/, ...(touch ? { "Everything to tap has 44 px": /small for a finger/ } : {}) };
    for (const [what, re] of Object.entries(kinds)) {
      const bad = found.filter((x) => re.test(x));
      await t.ok(`${what} (${size})`, !bad.length, `${bad.length}: ${bad.slice(0, 6).join(" · ")}`);
    }

    // ── The map under the hand
    if (["desktop", "iphone", "ipad"].includes(size)) {
      await w.tab("radar");
      await sleep(700);
      const cam = () => w.f.evaluate(() => { const c = FieldWorkspace.radar.camera(); return [c.x, c.y, c.z]; }), pane = await w.$("#map").boundingBox(), x = pane.x + pane.width * 0.4, y = pane.y + pane.height * (phone ? 0.24 : 0.35), was = await cam();
      await v.page.mouse.move(x, y);
      await v.page.mouse.down();
      await v.page.mouse.move(x + 60, y + 20, { steps: 6 });
      await v.page.mouse.move(x + 90, y + 30, { steps: 6 });
      await v.page.mouse.up();
      await sleep(700);
      const moved = await cam();
      await t.ok(`Dragging moves the map (${size})`, Math.abs(moved[0] - was[0]) + Math.abs(moved[1] - was[1]) > 0 && Math.abs(moved[2] - was[2]) < 0.01, JSON.stringify([was, moved]));
      if (engine === "chromium" && touch) {
        // Two fingers, as the browser itself gets them.
        const cdp = await v.ctx.newCDPSession(v.page), two = (a) => [{ x: x - a, y, id: 1 }, { x: x + a, y, id: 2 }];
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: two(30) });
        for (let i = 1; i <= 8; i++) (await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: two(30 + i * 9) }), await sleep(16));
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await sleep(700);
        const closer = await cam();
        await t.ok(`Two fingers bring the map closer, and the page itself doesn't zoom (${size})`, closer[2] > moved[2] + 0.5 && (await v.page.evaluate(() => visualViewport.scale)) === 1, JSON.stringify([moved, closer]));
      }
    }

    // ── On paper
    if (size === "desktop" && engine === "chromium") {
      w = await field(v, "site", "8101 Greenfield, Detroit, MI");
      await w.see("#overview h2", 15_000);
      await w.$("#siteTabs [data-v=walk]").click();
      await w.$("#observations").fill("Seen: door 3 closes badly.");
      await w.f.evaluate(() => (window.print = () => {}));
      await w.$("#summary [data-a=print]").click();
      const paper = await w.f.evaluate(() => document.querySelector("#paper").innerHTML), css = await w.f.evaluate(() => [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n"));
      const p = await v.more();
      await p.setContent(`<!doctype html><html class="embed"><style>${css}</style><body><header id="bar"></header><main id="app"></main><section id="paper">${paper}</section></body></html>`);
      const pdf = await p.pdf({ path: `${OUT}/h-brief.pdf`, format: "Letter" });
      await p.emulateMedia({ media: "print" });
      const said = (await p.locator("#paper").innerText()).replace(/\s+/g, " ");
      await t.ok("The printed brief says that it is internal, and has contact, size, plan, notes and sources", /INTERNAL FIELD BRIEF/.test(said) && /313-584-4040/.test(said) && /75,482 sq ft/.test(said) && /Trace the contractor route/.test(said) && /door 3 closes badly/.test(said) && /Sources/.test(said) && pdf.length > 5000, said.slice(0, 400));
      await t.ok("It says from when it is, and that outlines are no survey", /Dec 31, 2026/.test(said) && /not a survey/.test(said), said.slice(0, 200));
    }
    await t.ok(`No errors on the page (${size})`, !v.faults().length, v.faults().join(" | "));
    await v.end();
  }
}
