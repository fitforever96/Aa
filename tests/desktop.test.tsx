import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { isDesktopEligible, type DesktopGate } from "@/components/desktop/eligibility";
import { MarginBar, StationGrid } from "@/components/desktop/Figures";
import { Rail, toolHref } from "@/components/desktop/Rail";
import { deviceClass } from "@/lib/desktop/device";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15";
const WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

describe("which device gets the desktop look", () => {
  it.each([
    ["Windows laptop", WIN, 0, "desktop"],
    ["Windows laptop with a touch screen", WIN, 10, "desktop"],
    ["Mac", MAC, 0, "desktop"],
    ["Linux computer", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36", 0, "desktop"],
    ["Chromebook without touch", "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36", 0, "desktop"],
    // An iPad calls itself a Macintosh, also with a keyboard and a trackpad.
    ["iPad asking for desktop pages", MAC, 5, "tablet"],
    ["iPad", "Mozilla/5.0 (iPad; CPU OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Version/19.1 Mobile/15E148 Safari/604.1", 5, "tablet"],
    ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Version/19.1 Mobile/15E148 Safari/604.1", 5, "phone"],
    ["Android phone", "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36", 5, "phone"],
    ["Android tablet with a mouse", "Mozilla/5.0 (Linux; Android 16; SM-X910) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36", 5, "tablet"],
    ["Android tablet asking for desktop pages", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36", 5, "unknown"],
    ["Chromebook with touch", "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36", 10, "unknown"],
    ["something nobody knows", "Mozilla/5.0 (PlayStation 5) AppleWebKit/605.1.15", 0, "unknown"],
    ["no name at all", "", 0, "unknown"],
  ])("%s", (_, userAgent, maxTouchPoints, kind) => expect(deviceClass({ userAgent, maxTouchPoints })).toBe(kind));
  it("is unknown without a browser or without word about touch", () => {
    expect(deviceClass({ userAgent: WIN })).toBe("unknown");
    expect(deviceClass({})).toBe("unknown");
  });

  const gate = (x: Partial<DesktopGate>): DesktopGate => ({ enabled: true, device: "desktop", surface: "dashboard", ...x });
  it("needs the switch, a computer, a wide window with a mouse, and one of the six screens", () => {
    for (const surface of ["dashboard", "research", "review", "profit", "negotiate", "handoff"] as const) expect(isDesktopEligible(gate({ surface }), true)).toBe(true);
    expect(isDesktopEligible(gate({ enabled: false }), true)).toBe(false);
    expect(isDesktopEligible(gate({}), false)).toBe(false);
    for (const device of ["tablet", "phone", "unknown"] as const) expect(isDesktopEligible(gate({ device }), true)).toBe(false);
    for (const surface of [null, undefined, "residential", "settings", "toString"] as never[]) expect(isDesktopEligible(gate({ surface }), true)).toBe(false);
  });
});

describe("the new styles stay where they belong", () => {
  const css = readFileSync("src/components/desktop/desk.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  it("sit in one wide-window block, and every rule needs the mark on the Commercial workspace", () => {
    const open = css.indexOf("{");
    expect(css.slice(0, open).trim()).toBe("@media screen and (min-width: 1200px) and (hover: hover) and (pointer: fine)");
    // Nothing after the block it opens.
    let depth = 0,
      end = -1;
    for (let i = open; i < css.length && end < 0; i++) {
      depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
      if (!depth) end = i;
    }
    expect(css.slice(end + 1).trim()).toBe("");
    // Commas inside brackets don't separate selectors.
    const selectors = [...css.slice(open + 1, end).matchAll(/([^{}]+)\{/g)]
      .map((m) => m[1].trim())
      // The steps of an animation ("from", "14%") aren't selectors.
      .filter((x) => !x.startsWith("@") && !/^(?:from|to|[\d.]+%)(?:\s*,\s*(?:from|to|[\d.]+%))*$/.test(x))
      .flatMap((x) => x.split(/,(?![^(]*\))/))
      .map((x) => x.trim());
    expect(selectors.length).toBeGreaterThan(150);
    expect(selectors.filter((x) => !x.startsWith("[data-psx-desktop"))).toEqual([]);
    expect(css).not.toMatch(/(?<![\w-])(?:html|body|:root)\s*[,{]/);
  });
  it("Residential uses none of it", () => {
    const files = ["src/components/residential", "src/lib/residential", "src/app/residential"].flatMap((d) => readdirSync(d, { recursive: true }).map((f) => join(d, String(f)))).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/desktop\/|psx-|useDesktopLook/);
  });
  it("no shared part that Residential shows or calls behaves differently on the desktop", () => {
    const files = ["src/components/residential", "src/lib/residential", "src/app/residential"].flatMap((d) => readdirSync(d, { recursive: true }).map((f) => join(d, String(f)))).filter((f) => /\.tsx?$/.test(f));
    const shared = new Set(files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/from "@\/((?:components|lib)\/(?!residential)[^"]+)"/g)].map((m) => m[1])));
    expect(shared).toContain("components/chat/Reply");
    for (const m of shared) {
      const file = [`src/${m}.tsx`, `src/${m}.ts`].find((f) => existsSync(f))!;
      expect(readFileSync(file, "utf8"), m).not.toMatch(/desktop\/|onDesktop|useDesktopLook/);
    }
  });
});

describe("figures", () => {
  const marks = (html: string) => ({ all: (html.match(/<i\b/g) ?? []).length, same: (html.match(/data-is="same"/g) ?? []).length, extra: (html.match(/data-is="extra"/g) ?? []).length, removed: (html.match(/data-is="removed"/g) ?? []).length });
  const grid = (was: number, then: number, total: number) => marks(renderToStaticMarkup(<StationGrid was={was} then={then} total={total} />));
  it("draws every station once: kept, added, taken away or not due", () => {
    expect(grid(40, 80, 80)).toEqual({ all: 80, same: 40, extra: 40, removed: 0 });
    expect(grid(60, 60, 120)).toEqual({ all: 120, same: 60, extra: 0, removed: 0 });
    expect(grid(120, 30, 120)).toEqual({ all: 120, same: 30, extra: 0, removed: 90 });
    expect(grid(0, 10, 10)).toEqual({ all: 10, same: 0, extra: 10, removed: 0 });
  });
  it("draws nothing it can't draw truthfully", () => {
    for (const [a, b, c] of [
      [40, 80, 60],
      [-1, 4, 10],
      [1.5, 2, 10],
      [NaN, 2, 10],
      [100, 400, 500],
      [0, 0, 0],
    ])
      expect(grid(a, b, c).all).toBe(0);
  });
  it("shows a margin as a bar only where a bar is true; zero is a value", () => {
    const bar = (value: number | null) => renderToStaticMarkup(<MarginBar label="Margin" value={value} tone="good" />);
    expect(bar(50.388)).toContain("width:50.388%");
    expect(bar(0)).toContain("width:0%");
    expect(bar(-12)).not.toContain("psx-fill");
    expect(bar(-12)).toContain("−12%");
    expect(bar(null)).not.toContain("psx-fill");
    expect(bar(null)).toContain("—");
  });
});

describe("the left navigation", () => {
  const rail = (over: Partial<Parameters<typeof Rail>[0]>) => renderToStaticMarkup(<Rail at="dashboard" frame={null} residential={<a href="/residential">Residential</a>} name="Jordan Sample" title="Account Manager" {...over} />);
  it("leads to every part of the app and to nothing that isn't there", () => {
    const html = rail({});
    for (const href of ["/", "/compose", "/intel", "/residential", "/estimates", "/library", "/knowledge", "/settings"]) expect(html).toContain(`href="${href}"`);
    // Without a proposal there is no group for one.
    expect(html).not.toContain("Active account");
    expect(html).toContain("JS");
  });
  it("names the account its shortcuts belong to, long names included", () => {
    const name = "Sample & Sons Refrigerated Warehousing and Distribution of the Upper Midwest";
    const html = rail({ at: "research", current: { id: "pro_9", name, negotiable: true } });
    expect(html).toContain("Active account</h2>");
    expect(html).toContain(`title="${name.replace("&", "&amp;")}"`);
    for (const at of ["review", "profit", "negotiate", "handoff"] as const) expect(html).toContain(toolHref("pro_9", at).replaceAll("&", "&amp;"));
  });
  it("is the same on the pages that keep their own layout, and says which one is open", () => {
    for (const [path, label] of [["/library", "Library"], ["/import", "Library"], ["/knowledge", "Knowledge"], ["/settings", "Settings"]]) {
      const html = rail({ at: "pages", path });
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>(?:(?!</a>).)*${label}`));
    }
    expect(rail({ at: "pages", path: "/compose" })).not.toContain("aria-current");
  });
  it("marks one place, and leaves Negotiation out while the quote has an open question", () => {
    const active = { id: "pro_1", name: "Alder Creek", negotiable: false };
    const html = rail({ at: "review", frame: { at: "review", active, go: null } });
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain(toolHref("pro_1", "profit").replaceAll("&", "&amp;"));
    expect(html).not.toContain(">Negotiation<");
    expect(rail({ at: "review", frame: { at: "review", active: { ...active, negotiable: true }, go: null } })).toMatch(/Negotiation/);
  });
});
