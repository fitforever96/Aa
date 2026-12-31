// The map editor in its frame, read and used the way a rep does. Nothing in here looks inside the editor's code.
import { flat, sleep } from "./stage.mjs";

const FRAME = 'iframe[title="Map editor"]';
/** Two numbers that mean the same spot, a hundredth of a foot apart at most. */
export const same = (a, b, by = 0.011) => Math.abs(a - b) <= by;

export function editor(page) {
  const f = page.frameLocator(FRAME);
  const e = {
    f,
    page,
    /** The first visible control for an action. */
    act: (a, v) => f.locator(`[data-a="${a}"]${v === undefined ? "" : `[data-v="${v}"]`}:visible`).first(),
    canvas: f.locator("#view"),
    dialog: f.locator("dialog[open]").first(),
    title: async () => flat(await f.locator("#modalTitle").textContent({ timeout: 800 }).catch(() => "")),
    said: async () => flat(await f.locator("dialog[open] [role=alert]:visible, #toast:visible").allTextContents().then((x) => x.join(" ")).catch(() => "")),
    /** Everything on the editor's screen, the closed parts too. */
    text: async () => flat(await f.locator("body").innerText({ timeout: 1500 }).catch(() => "")),
    async ready(ms = 20_000) {
      await page.locator(FRAME).waitFor({ timeout: ms });
      await f.locator("dialog[open], #meta span").first().waitFor({ timeout: ms });
    },
    gone: (ms = 15_000) => page.locator(FRAME).waitFor({ state: "detached", timeout: ms }),
    /** What is on the plan, from the list under Type changes. Opens it and closes it again. */
    async drawing({ keys = false } = {}) {
      if (await e.dialog.isVisible().catch(() => false)) throw new Error(`a question is open: ${await e.title()}`);
      if (keys) await page.keyboard.press("e");
      else await e.act("textEdit").click();
      await f.locator("#directions").waitFor();
      const list = await f.locator("dialog[open] .ids p").allTextContents();
      const head = flat(await f.locator("dialog[open] .mbody > p").first().textContent());
      await page.keyboard.press("Escape");
      await e.dialog.waitFor({ state: "hidden" });
      return read(list, head);
    },
    /** Typed changes, previewed and applied. */
    async type(lines, { apply = true } = {}) {
      await e.act("textEdit").click();
      const exact = e.act("editMode", "exact");
      if (await exact.count()) await exact.click();
      await f.locator("#directions").fill(lines);
      await e.act("previewEdit").click();
      if (!apply) return;
      await e.act("applyEdit").click();
      await e.dialog.waitFor({ state: "hidden" });
    },
    /** A new map from exact lines, without any AI: "Blank 60 by 40 ft", then commands. */
    async sketch(lines) {
      await f.locator("#brief").fill(lines);
      await e.act("draftLocal").click();
      await e.dialog.waitFor({ state: "hidden" });
    },
    /** Done, into the proposal that is offered first or the one with this name. */
    async attach(name, { verified = false } = {}) {
      await e.act("done").click();
      const to = f.locator("#destination");
      await to.waitFor();
      if (name) await to.selectOption({ label: await to.locator("option", { hasText: name }).first().textContent() });
      if (verified) await f.locator("#verified").check();
      await e.act("attach").click();
    },
  };
  return e;
}

/** "Device 1 · Monitor · 5, 3" and "Shape 1 · wall · 30, 1". */
function read(list, head) {
  const out = { size: (/([\d.]+) × ([\d.]+) ft/.exec(head) ?? []).slice(1).map(Number), pins: [], shapes: [] };
  for (const line of list.map(flat)) {
    const [, what, name, x, y] = /^(Device|Shape) \d+ · (.*) · ([\d.]+), ([\d.]+)$/.exec(line) ?? [];
    if (!what) throw new Error(`the list has a line of another form: ${line}`);
    out[what === "Device" ? "pins" : "shapes"].push({ name, x: Number(x), y: Number(y) });
  }
  return out;
}

/** Opens the editor from the card of a proposal, in the Equipment step (3) or the Review step (7). */
export async function openMap(page, base, id, { step = 3, button = /^(?:Create map|Add another map)$/ } = {}) {
  await page.goto(`${base}/proposal?id=${id}&step=${step}`);
  await page.getByRole("button", { name: button }).first().click();
  const e = editor(page);
  await e.ready();
  return e;
}

/** What has the focus, in the page or in the editor's frame: its name as a screen reader would say it. */
export async function focused(page) {
  for (const f of page.frames()) {
    const at = await f
      .evaluate(() => {
        const a = document.activeElement;
        if (!document.hasFocus() || !a || a === document.body || a.tagName === "IFRAME") return "";
        return (a.getAttribute("aria-label") || a.labels?.[0]?.textContent || a.textContent || a.title || a.id || a.tagName).trim().slice(0, 120);
      })
      .catch(() => "");
    if (at) return flat(at);
  }
  return "";
}
/** Presses Tab until the focus is on something with this name. Tells how often, or 0 when it never came. */
export async function tabTo(page, name, { most = 200, key = "Tab" } = {}) {
  for (let n = 1; n <= most; n++) {
    await page.keyboard.press(key);
    if (name.test(await focused(page))) return n;
  }
  return 0;
}
/** Waits for the storage to have what is asked for. */
export async function until(read, fits, ms = 8000) {
  let last;
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (fits((last = await read().catch(() => undefined)))) break;
  return last;
}
