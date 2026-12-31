// The same work on every screen: mouse, trackpad, fingers, both at once, upright and sideways, on a full map and without motion.
import { arg, flat, made, seed, SIZES, sleep, stored } from "./stage.mjs";
import { editor, openMap, same, until } from "./map.mjs";

export const engines = ["chromium", "webkit"];

/** The most a map can hold: 300 shapes and 500 points. */
const DENSE = {
  version: 1, id: "map-dense", title: "Northline Demo Packaging", area: "Whole floor", width: 400, depth: 230, angle: -16, pitch: 52, demo: false, verified: false, scope: "", source: "Manual", assumptions: [],
  objects: Array.from({ length: 300 }, (_, i) => ({ id: `s${i}`, kind: ["rack", "crate", "table", "machine", "shelf", "column"][i % 6], label: "", x: 14 + (i % 25) * 15.5, y: 14 + Math.floor(i / 25) * 17.5, w: 9, d: 4, angle: 0 })),
  pins: Array.from({ length: 500 }, (_, i) => ({ id: `p${i}`, type: ["Bait station", "Monitor", "Snap trap", "Insect light"][Math.floor(i / 125)], where: `Aisle ${(i % 25) + 1}, bay ${Math.floor(i / 25) + 1}`, note: "", group: "", x: 6 + (i % 25) * 16.1, y: 7 + Math.floor(i / 25) * 11.2 })),
};

/** Fingers on the glass. Chromium takes them like a real screen would; in Safari's engine the events are made in the page. */
async function fingers(page, engine) {
  const line = engine === "chromium" ? await page.context().newCDPSession(page) : null;
  let down = 0;
  const send = async (points) => {
    const type = points.length > down ? "touchStart" : points.length < down ? "touchEnd" : "touchMove";
    if (line) await line.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    else
      await page.frames().find((f) => /map-editor/.test(f.url())).evaluate(
        ({ points, down }) => {
          const view = document.getElementById("view"), last = (window.lastSpots ??= []), most = Math.max(points.length, down);
          for (let i = 0; i < most; i++) {
            const [x, y] = points[i] ?? last[i], type = i >= points.length ? "pointerup" : i >= down ? "pointerdown" : "pointermove";
            last[i] = [x, y];
            view.dispatchEvent(new PointerEvent(type, { pointerId: 70 + i, pointerType: "touch", isPrimary: i === 0, clientX: x, clientY: y, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, bubbles: true, cancelable: true }));
          }
        },
        { points, down },
      );
    down = points.length;
    await sleep(16);
  };
  const way = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  return {
    async drag(from, to, steps = 8) {
      await send([from]);
      for (let i = 1; i <= steps; i++) await send([way(from, to, i / steps)]);
      await send([]);
    },
    async pinch([a, b], [c, d], steps = 8) {
      await send([a]);
      await send([a, b]);
      for (let i = 1; i <= steps; i++) await send([way(a, c, i / steps), way(b, d, i / steps)]);
      await send([d]);
      await send([]);
    },
  };
}

/** What is wrong with the layout in the editor once it rests: not to be seen, cut off, too small for a finger, or a field an iPhone would zoom into. */
const layout = (page, touch) =>
  page.frames().find((f) => /map-editor/.test(f.url())).evaluate(async (touch) => {
    await Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))), new Promise((ok) => setTimeout(ok, 3000))]);
    const out = [], W = innerWidth, H = innerHeight, root = document.querySelector("dialog[open]") ?? document.body;
    if (getComputedStyle(root).opacity !== "1") out.push(`it can’t be seen: ${getComputedStyle(root).opacity} of 1`);
    if (document.documentElement.scrollWidth > W + 1) out.push(`the page is ${document.documentElement.scrollWidth - W} px too wide`);
    for (const b of root.querySelectorAll("button, input, select, textarea, a")) {
      const r = b.getBoundingClientRect(), css = getComputedStyle(b), name = (b.getAttribute("aria-label") || b.textContent || b.id).trim().slice(0, 30);
      if (!r.width || !r.height || css.visibility === "hidden" || css.opacity === "0" || b.type === "file" || b.type === "checkbox" || b.type === "radio") continue;
      // What scrolls may be below. What stands still has to be on the screen.
      let box = b.parentElement, rolls = false;
      while (box && box !== document.body) (/(auto|scroll)/.test(getComputedStyle(box).overflowY + getComputedStyle(box).overflowX) && (rolls = true), (box = box.parentElement));
      if (!rolls && (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1)) out.push(`“${name}” is cut off`);
      if (touch && b.tagName === "BUTTON" && (r.height < 40 || r.width < 34)) out.push(`“${name}” is ${Math.round(r.width)} × ${Math.round(r.height)} px`);
      if (touch && /INPUT|TEXTAREA|SELECT/.test(b.tagName) && parseFloat(css.fontSize) < 16 && b.type !== "range") out.push(`“${name}” has ${css.fontSize} text, so an iPhone zooms in`);
    }
    return [...new Set(out)];
  }, touch);

export default async function run(t, { profile, engine }) {
  const only = arg("only").split(",").filter(Boolean), rows = made();
  rows.find((p) => p.id === "depot").placementMaps = [DENSE];
  for (const size of Object.keys(SIZES).filter((s) => !only.length || only.includes(s))) {
    const touch = !!SIZES[size].hasTouch, mouse = !touch || size === "touch laptop", narrow = SIZES[size].viewport.width < 900;
    const s = await profile({ size, calm: false }), page = await s.page(), on = (name) => `${size}: ${name}`;
    t.watch(page);
    await seed(page, s.base, rows);
    const press = (l) => (touch ? l.tap() : l.click());
    await page.goto(`${s.base}/proposal?id=diner&step=3`);
    await press(page.getByRole("button", { name: "Create map" }).first());
    const e = editor(page);
    await e.ready();
    if (touch && !mouse) await t.ok(on("the new map opens without calling up the keyboard"), !(await e.f.locator("input:focus, textarea:focus").count()));
    let wrong = await layout(page, touch && !mouse);
    await t.ok(on("the first question fits the screen"), !wrong.length, wrong.join("; "));
    await t.picture(`${size}-new`);
    await press(e.act("blank"));
    await e.f.locator("#newWidth").waitFor();
    await press(e.act("makeBlank"));
    await e.dialog.waitFor({ state: "hidden" });

    // ── Walls and devices by tapping
    const inner = () => page.frames().find((f) => /map-editor/.test(f.url()));
    // Where a spot of the plan is on the screen while the whole plan is shown. The map gets smaller when the panel opens next to it.
    const seen = async (x, y) => {
      const b = await e.canvas.boundingBox(), k = Math.min(b.width / 60, b.height / 40) * 0.87;
      return [b.x + b.width / 2 + (x - 30) * k, b.y + b.height / 2 + (y - 20) * k];
    };
    const tap = ([x, y]) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
    /** Until the picture stands still: a slow computer needs longer to glide to the whole plan. */
    const rest = async () => {
      await sleep(150);
      for (let last = await e.canvas.screenshot(), n = 0; n < 30; n++) {
        await sleep(150);
        const now = await e.canvas.screenshot();
        if (now.equals(last)) return;
        last = now;
      }
    };
    const covered = [];
    /** Taps a spot of the plan, and notes when something lies over it. */
    const tapOn = async (x, y) => {
      const to = await seen(x, y), over = await inner().evaluate(([a, b]) => { const o = document.elementFromPoint(a, b); return o?.id === "view" ? "" : (o?.closest("button, div[id], section")?.id || o?.textContent || "?").trim().slice(0, 30); }, to);
      if (over) covered.push(`${x}, ${y} by ${over}`);
      await tap(to);
      await sleep(touch ? 380 : 60);
    };
    await rest();
    const corner = await seen(0, 0), end = await seen(60, 40), under = await inner().evaluate(([[a, b], [c, d]]) => {
      let n = 0;
      for (let i = 0; i < 24; i++) for (let j = 0; j < 16; j++) n += document.elementFromPoint(a + ((c - a) * (i + 0.5)) / 24, b + ((d - b) * (j + 0.5)) / 16)?.id !== "view";
      return n / (24 * 16);
    }, [corner, end]);
    await t.ok(on("four fifths of the plan can be tapped while drawing walls"), under < 0.2, `${Math.round(under * 100)} % lie under buttons`);
    if (under > 0.02) console.log(`  ${size} (${engine}): ${Math.round(under * 100)} % of the plan lie under buttons while drawing walls`);
    for (const c of [[16, 6], [50, 6], [50, 26], [16, 26]]) await tapOn(...c);
    await press(e.act("closewall"));
    await t.reads(on("four taps and Close outline make four walls"), async () => (await e.drawing()).shapes.length, 4);
    await press(e.act("tool", "pin"));
    await rest();
    const spots = [[18, 10], [44, 10], [18, 22], [34, 16]];
    for (const c of spots) await tapOn(...c);
    let d = await e.drawing();
    const px = (1.6 * 60) / ((await seen(60, 0))[0] - (await seen(0, 0))[0]);
    await t.ok(on("each tap sets one device"), d.pins.length === 4, d.pins.length);
    await t.ok(on("exactly where it was tapped"), d.pins.length === 4 && spots.every(([x, y], i) => same(d.pins[i].x, x, 0.1 + px) && same(d.pins[i].y, y, 0.1 + px)), JSON.stringify(d.pins));
    await t.ok(on("nothing lay over the spots that were tapped"), !covered.length, covered.join("; "));
    const [p, q, r, z] = d.pins;
    const count = async () => (await e.drawing()).pins.length, places = async () => JSON.stringify((await e.drawing()).pins);
    const hand = touch ? await fingers(page, engine) : null;

    // ── No accidental moves
    if (hand) {
      await press(e.act("tool", "pin"));
      await hand.drag(await seen(26, 14), await seen(38, 20));
      await t.ok(on("a finger that slides across the map sets no device"), (await count()) === 4);
      await press(e.act("tool", "select"));
      const before = await places();
      await press(e.act("fit"));
      await rest();
      await hand.drag(await seen(p.x, p.y), await seen(p.x + 12, p.y + 5));
      await t.ok(on("moving the plan with a finger on a device leaves the device alone"), (await places()) === before, await places());
      await press(e.act("fit"));
      await rest();
      const still = () => page.evaluate(() => `${Math.round(visualViewport.scale * 100)} ${Math.round(scrollX)} ${Math.round(scrollY)}`), window = await still(), small = await e.canvas.screenshot();
      await hand.pinch([await seen(p.x, p.y), await seen(38, 20)], [await seen(p.x - 6, p.y - 3), await seen(46, 24)]);
      await sleep(300);
      await t.ok(on("a pinch zooms the map, not the page"), (await still()) === window && !small.equals(await e.canvas.screenshot()), `${window} before, ${await still()} after`);
      await t.ok(on("a pinch that starts on a device moves nothing"), (await places()) === before, await places());
      await press(e.act("fit"));
      await rest();
      await tap(await seen(p.x, p.y));
      await t.reads(on("a tap picks the device"), async () => flat(await e.f.locator("#status").innerText()), /^(?:Point|Device) 01/);
      await rest();
      const from = await seen(p.x, p.y), to = await seen(p.x + 12, p.y);
      await hand.drag(from, to, 40);
      d = await e.drawing();
      // The first few pixels only tell a tap from a pull, so it may stay that much behind.
      await t.ok(on("the picked device follows the finger, and only that one"), same(d.pins[0].x, p.x + 12, (12 * 12) / (to[0] - from[0])) && d.pins[0].x > p.x + 6 && same(d.pins[0].y, p.y, 1) && d.pins.slice(1).every((x, i) => same(x.x, [q, r, z][i].x)), JSON.stringify(d.pins));
      await press(e.act("undo"));
      await t.ok(on("one undo puts it back"), (await places()) === before, await places());
    }
    if (mouse) {
      await press(e.act("tool", "select"));
      await press(e.act("fit"));
      await rest();
      const before = await places();
      await page.mouse.move(...(await seen(q.x, q.y)));
      await page.mouse.down();
      const [from, to] = [await seen(q.x, q.y), await seen(q.x - 4, q.y + 3)];
      for (let i = 1; i <= 12; i++) (await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12), await sleep(30));
      await page.mouse.up();
      d = await e.drawing();
      await t.ok(on("the mouse carries a device"), same(d.pins[1].x, q.x - 4, 0.8) && same(d.pins[1].y, q.y + 3, 0.8), JSON.stringify([q, d.pins[1]]));
      await e.act("undo").click();
      await t.ok(on("and undo puts it back"), (await places()) === before);
      // All in one go, as a quick hand or a busy computer does it.
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(...to, { steps: 3 });
      await page.mouse.up();
      d = await e.drawing();
      await t.ok(on("a quick pull drops it at the pointer too"), same(d.pins[1].x, q.x - 4, 0.8) && same(d.pins[1].y, q.y + 3, 0.8), JSON.stringify([q, d.pins[1]]));
      if ((await places()) !== before) await e.act("undo").click();
      // A trackpad: two fingers move the plan, a pinch zooms at the pointer. The mark for it is Ctrl, as browsers send it.
      const fresh = async () => {
        await press(e.act("tool", "pin"));
        await press(e.act("fit"));
        await rest();
      };
      await fresh();
      const here = await seen(26, 22), k = 26 / (here[0] - (await seen(0, 0))[0]);
      await page.mouse.move(...here);
      await page.mouse.wheel(12, 40);
      await sleep(250);
      await page.mouse.click(...here);
      d = await e.drawing();
      await t.ok(on("two fingers on a trackpad move the plan"), d.pins.length === 5 && same(d.pins.at(-1).x, 26 + 12 * k, 0.8) && same(d.pins.at(-1).y, 22 + 40 * k, 0.8), JSON.stringify([d.pins.at(-1), k]));
      await press(e.act("undo"));
      await fresh();
      const wide = await e.canvas.screenshot();
      await page.mouse.move(...here);
      await page.keyboard.down("Control");
      for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -30);
      await page.keyboard.up("Control");
      await sleep(300);
      const close = await e.canvas.screenshot();
      await page.mouse.click(...here);
      d = await e.drawing();
      await t.ok(on("a trackpad pinch zooms at the pointer, and the page stays as it is"), !wide.equals(close) && d.pins.length === 5 && same(d.pins.at(-1).x, 26, 0.6) && same(d.pins.at(-1).y, 22, 0.6) && (await page.evaluate(() => devicePixelRatio)) === (SIZES[size].deviceScaleFactor ?? 1), JSON.stringify(d.pins.at(-1)));
      await press(e.act("undo"));
      await press(e.act("fit"));
    }

    // ── The layout, upright and sideways
    wrong = await layout(page, touch && !mouse);
    await t.ok(on("every control of the editor fits and is large enough"), !wrong.length, wrong.join("; "));
    await t.picture(`${size}-map`);
    if (touch && !mouse) {
      const { width, height } = page.viewportSize(), before = await places();
      await page.setViewportSize({ width: height, height: width });
      await sleep(500);
      wrong = await layout(page, true);
      await t.ok(on("turned around everything still fits"), !wrong.length, wrong.join("; "));
      await t.ok(on("and the drawing is the same"), (await places()) === before);
      await page.setViewportSize({ width, height });
      await sleep(400);
    }
    if (narrow || touch) {
      await press(e.act("tool", "select"));
      const list = e.act("tab", "items");
      if (await list.isVisible().catch(() => false)) await press(list);
      wrong = await layout(page, touch && !mouse);
      await t.ok(on("the list of devices fits"), !wrong.length, wrong.join("; "));
      await t.picture(`${size}-list`);
    }

    // ── Done
    const n = await count();
    await press(e.act("done"));
    await e.f.locator("#destination").waitFor();
    wrong = await layout(page, touch && !mouse);
    await t.ok(on("the last question fits the screen"), !wrong.length, wrong.join("; "));
    await t.picture(`${size}-done`);
    await press(e.act("attach"));
    await e.gone();
    await t.ok(on("the map is in the proposal"), (await until(() => stored(page, "proposals", "diner"), (x) => x.placementMaps?.length === 1)).placementMaps?.[0].pins.length === n && n === 4, n);
    await t.ok(on("the proposal isn’t wider than the screen"), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await t.picture(`${size}-card`);

    // ── A full map, and fast changes of the view
    await openMap(page, s.base, "depot", { button: /^Edit map$/ });
    await sleep(900);
    const frame = inner();
    await frame.evaluate(() => {
      window.gaps = [];
      let was = performance.now();
      const tick = (now) => (window.gaps.push(now - was), (was = now), requestAnimationFrame(tick));
      requestAnimationFrame(tick);
    });
    for (let i = 0; i < 10; i++) {
      await press(e.act(i % 2 ? "3d" : "plan"));
      await sleep(70);
    }
    for (const a of ["in", "in", "out", "in", "out", "fit"]) await press(e.act(a));
    await press(e.act("plan"));
    await sleep(700);
    const gaps = (await frame.evaluate(() => window.gaps)).sort((x, y) => x - y);
    await t.ok(on("after ten fast changes of the view it shows what was pressed last"), (await e.f.locator("#cam2").getAttribute("aria-pressed")) === "true" && (await e.f.locator("#cam3").getAttribute("aria-pressed")) === "false");
    await t.ok(on("the full map never stands still for a second"), gaps.at(-1) < 1000, `longest ${Math.round(gaps.at(-1))} ms`);
    console.log(`  ${size} (${engine}), 300 shapes and 500 points: half of the pictures within ${Math.round(gaps[Math.floor(gaps.length / 2)])} ms, 95 of 100 within ${Math.round(gaps[Math.floor(gaps.length * 0.95)])} ms, longest ${Math.round(gaps.at(-1))} ms`);
    await t.ok(on("and nothing on it has moved"), (await e.drawing()).pins.every((x, i) => same(x.x, DENSE.pins[i].x, 0.02) && same(x.y, DENSE.pins[i].y, 0.02)));
    await t.picture(`${size}-full`);
    await t.ok(on("no errors on the page"), !s.errors.length, s.errors.join(" | "));
    await s.ctx.close();
  }

  // ── Somebody who asked for less motion
  if (only.length) return;
  for (const calm of [true, false]) {
    const s = await profile({ calm }), page = await s.page();
    t.watch(page);
    await seed(page, s.base, rows);
    const e = await openMap(page, s.base, "depot", { button: /^Edit map$/ });
    await sleep(1200);
    await e.act("plan").click();
    await sleep(1200);
    await e.act("3d").click();
    await sleep(60);
    const early = await e.canvas.screenshot();
    await sleep(1200);
    const late = await e.canvas.screenshot();
    if (calm) await t.ok("With less motion the new view is there at once", early.equals(late));
    else await t.ok("Without that wish it glides there", !early.equals(late));
    await s.ctx.close();
  }
}
