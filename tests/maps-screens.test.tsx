// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { act, useSyncExternalStore, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rail } from "@/components/desktop/Rail";
import { MapEditor } from "@/components/maps/MapEditor";
import { MapsCard } from "@/components/maps/MapsCard";
import { ToastProvider } from "@/components/shell/Toast";
import MapsPage from "@/app/maps/page";
import { setAccess } from "@/lib/ai/who";
import { db, ensureSeeded, saveProposal, setDB, StudioDB, updateSettings } from "@/lib/db";
import { mapsOf, saveMap } from "@/lib/maps/store";
import type { PlacementMap } from "@/lib/maps/types";
import { commercialKey } from "@/lib/quote/key";
import type { Proposal } from "@/lib/types";
import { useProposal } from "@/lib/useProposal";
import { deviceProgram, proposalWith } from "./helpers";
import { perimeter, receiving } from "./maps";

/** The screens around the map editor. The editor's page itself is a stand-in here: the tests say what it would send. Every site is made up. */

vi.mock("@/lib/maps/pdf", () => ({ mapPicture: async (m: { id: string }) => `data:image/png;base64,${btoa(m.id)}` }));
// Like the app's router: the address changes, and whoever reads it is told.
const told = new Set<() => void>();
const go = (how: "pushState" | "replaceState") => (to: string) => window.history[how](null, "", to);
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(useSyncExternalStore((f) => (told.add(f), () => void told.delete(f)), () => window.location.search, () => "")),
  usePathname: () => window.location.pathname,
  useRouter: () => ({ push: go("pushState"), replace: go("replaceState"), back: () => window.history.back() }),
}));
for (const how of ["pushState", "replaceState"] as const) {
  const real = window.history[how].bind(window.history);
  window.history[how] = (...x) => (real(...x), told.forEach((f) => f()));
}
window.addEventListener("popstate", () => told.forEach((f) => f()));
Element.prototype.scrollIntoView = vi.fn();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement;
const show = async (ui: ReactNode) => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root!.render(<ToastProvider>{ui}</ToastProvider>));
};
/** Waits until something is true, while React keeps up. */
const until = async <T,>(what: () => T | null | undefined | false): Promise<T> => {
  for (let i = 0; i < 200; i++) {
    const x = what();
    if (x) return x;
    await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  }
  throw new Error(`It never happened: ${what}\n${document.body.textContent!.slice(0, 600)}`);
};
const button = (name: string | RegExp, within: ParentNode = document) => [...within.querySelectorAll<HTMLButtonElement>("button")].find((b) => (typeof name === "string" ? (b.getAttribute("aria-label") ?? b.textContent!.trim()) === name : name.test(b.getAttribute("aria-label") ?? b.textContent!)));
const press = async (name: string | RegExp, within?: ParentNode) => {
  const b = await until(() => button(name, within));
  await act(async () => b.click());
};
const text = () => document.body.textContent!.replace(/\s+/g, " ");
const stored = async (id: string) => (await db().proposals.get(id))!;

/** What the editor's page does on the other side of the frame. */
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Placement map"]');
const frame = () => dialog()?.querySelector("iframe") ?? null;
let received: Record<string, unknown>[] = [];
const editor = async (data: object) => {
  const f = await until(frame);
  f.contentWindow!.postMessage = ((m: Record<string, unknown>) => void received.push(m)) as never;
  await act(async () => {
    window.dispatchEvent(new MessageEvent("message", { data, origin: window.location.origin, source: f.contentWindow }));
    await new Promise((r) => setTimeout(r, 5));
  });
};
const answered = (kind: string) => until(() => received.find((m) => m.kind === kind));
const init = async () => {
  await editor({ kind: "ps:ready" });
  return (await answered("ps:init")) as unknown as { proposals: { id: string; title: string; revision: string; maps: PlacementMap[] }[]; proposalId?: string; mapId?: string; ai: boolean; aiName: string };
};
const done = async (proposalId: string, map: PlacementMap) => {
  const p = ((await answered("ps:init")) as unknown as Awaited<ReturnType<typeof init>>).proposals.find((x) => x.id === proposalId)!;
  await editor({ kind: "ps:attach", requestId: `r${received.length}`, proposalId, expectedRevision: p.revision, map });
  return (await answered("ps:saved")) as { error?: string };
};

const site = async (name: string, maps: PlacementMap[] = [], over: Partial<Proposal> = {}) => {
  const p = proposalWith(deviceProgram(6, 12));
  p.customer.name = p.property.name = name;
  let saved = await saveProposal({ ...p, ...over, status: "draft" });
  for (const map of maps) saved = await saveMap({ proposalId: p.id, expectedRevision: saved.updatedAt, map });
  if (over.status && over.status !== "draft") saved = await saveProposal({ ...saved, status: over.status });
  return saved;
};
/** A proposal screen as far as the card needs one: a working copy that is saved a moment after each change. */
function Screen({ id, typed }: { id: string; typed?: (p: Proposal) => void }) {
  const { proposal, adopt, flush, update } = useProposal(id);
  if (!proposal) return null;
  return (
    <>
      <button onClick={() => update((d) => void (d.internalNotes = "Typed a moment ago"))}>Type</button>
      <MapsCard
        key={proposal.id}
        p={proposal}
        step={3}
        commit={async (run) => {
          await flush();
          const next = await run();
          typed?.(next);
          adopt(next);
          return next;
        }}
      />
    </>
  );
}

beforeEach(async () => {
  received = [];
  window.history.replaceState(null, "", "/Aa/proposal?id=x&step=3");
  setDB(new StudioDB(`maps-screens-${Math.random()}`));
  await ensureSeeded();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.unstubAllEnvs();
});

describe("the way in", () => {
  const rail = () => renderToStaticMarkup(<Rail at="pages" path="/maps" frame={null} residential={null} name="" title="" />);
  it("stands after Estimates in the desktop navigation, and marks the open page", () => {
    // Field Intelligence has a group of its own, and tests of its own.
    vi.stubEnv("NEXT_PUBLIC_FIELD_INTELLIGENCE", "off");
    expect([...rail().matchAll(/<\/svg> ([^<]+)<\/a>/g)].map((m) => m[1])).toEqual(["New proposal", "Dashboard", "Pest Intelligence", "Estimates", "Placement maps", "Library", "Knowledge", "Settings"]);
    expect(rail()).toMatch(/aria-current="page"[^>]*href="\/maps"|href="\/maps"[^>]*aria-current="page"/);
  });
  it("is nowhere while the feature is switched off, and saved maps stay", async () => {
    const p = await site("Meridian Works", [receiving()]);
    vi.stubEnv("NEXT_PUBLIC_PLACEMENT_MAPS", "off");
    expect(rail()).not.toContain("Placement maps");
    await show(<Screen id={p.id} />);
    await until(() => button("Type"));
    expect(text()).not.toContain("Placement maps");
    await act(async () => root!.render(<MapsPage />));
    expect(text()).toContain("Placement maps are switched off");
    expect((await stored(p.id)).placementMaps).toHaveLength(1);
  });
  it("the page is one of the Commercial pages with the shared navigation, and is there without internet", () => {
    expect(readFileSync("src/components/shell/AppShell.tsx", "utf8")).toMatch(/const PAGES = .*\|maps\)/);
    expect(readFileSync("public/sw.js", "utf8")).toContain('"/maps"');
  });
});

describe("the maps of a proposal", () => {
  it("says what a map is for before there is one, and opens the editor for a new one without writing anything", async () => {
    const p = await site("Birch Street Diner");
    const before = await stored(p.id);
    await show(<Screen id={p.id} />);
    await until(() => button("Create map"));
    expect(text()).toContain("extra pages at the end of the customer PDF. It never changes the quote.");
    await press("Create map");
    expect(window.location.search).toBe("?id=x&step=3&map=new");
    expect((await until(dialog)).getAttribute("aria-modal")).toBe("true");
    expect(text()).toContain("Opening the map");
    const told = await init();
    expect([told.proposalId, told.mapId, told.ai, told.aiName]).toEqual([p.id, undefined, false, ""]);
    expect(told.proposals.map((x) => x.title)).toEqual(["Birch Street Diner"]);
    expect(text()).not.toContain("Opening the map");
    expect(document.activeElement?.tagName).toBe("IFRAME");
    await editor({ kind: "ps:close" });
    await until(() => !dialog());
    await until(() => !window.location.search.includes("map="));
    expect(await stored(p.id)).toEqual(before);
  });

  it("saves what was typed before it opens, and takes the saved map over at once", async () => {
    const p = await site("Birch Street Diner");
    const taken: Proposal[] = [];
    await show(<Screen id={p.id} typed={(x) => taken.push(x)} />);
    await press("Type");
    await press("Create map");
    const told = await init();
    const now = await stored(p.id);
    expect(now.internalNotes).toBe("Typed a moment ago");
    expect(told.proposals[0].revision).toBe(now.updatedAt);
    const r = await done(p.id, receiving({ id: "map-1" }));
    expect(r.error).toBeUndefined();
    // Already there behind the editor, before it closes.
    await until(() => host.querySelector('[data-map="map-1"]'));
    expect(taken.at(-1)!.placementMaps).toHaveLength(1);
    await editor({ kind: "ps:close" });
    await until(() => !dialog());
    await until(() => text().includes("Map saved in Birch Street Diner."));
    expect(text()).toMatch(/Receiving suite6 points · still a draft/);
    expect(host.querySelector("img")!.getAttribute("alt")).toBe("Map of Receiving suite");
    expect(button("Add another map")).toBeTruthy();
    // A drawing is no change of the deal.
    expect(commercialKey(await stored(p.id))).toBe(commercialKey(now));
    expect((await stored(p.id)).quote).toEqual(now.quote);
  });

  it("edits one, leaves it out and puts it back, and removes it with a way back to the same place", async () => {
    const p = await site("Meridian Works", [receiving({ id: "one" }), perimeter({ id: "two" })]);
    await show(<Screen id={p.id} />);
    const row = (id: string) => host.querySelector<HTMLElement>(`[data-map="${id}"]`)!;
    await until(() => row("two"));
    await press("Edit map", row("two"));
    expect(window.location.search).toContain("map=two");
    expect((await init()).mapId).toBe("two");
    await editor({ kind: "ps:close" });
    await until(() => !dialog());

    await press("Leave out of the PDF", row("one"));
    await until(() => button("Put in the PDF"));
    expect(row("one").textContent).toContain("not in the customer PDF");
    expect(mapsOf(await stored(p.id)).map((m) => !!m.leftOut)).toEqual([true, false]);

    const before = mapsOf(await stored(p.id));
    await press("Remove the map Receiving suite");
    await until(() => text().includes("The map “Receiving suite” was removed."));
    expect(mapsOf(await stored(p.id)).map((m) => m.id)).toEqual(["two"]);
    await press("Undo");
    await until(() => row("one"));
    expect(mapsOf(await stored(p.id))).toEqual(before);
    await press("Put in the PDF");
    await until(() => !button("Put in the PDF"));
    expect(mapsOf(await stored(p.id)).some((m) => m.leftOut)).toBe(false);
  });

  it("a proposal nobody may change any more says what to do instead", async () => {
    const sold = await site("Meridian Works", [receiving({ id: "one" })]);
    await saveProposal({ ...sold, sold: { version: 1, key: "k", at: "2026-12-30T12:00:00.000Z", versionId: "v" } });
    await show(<Screen id={sold.id} />);
    await until(() => host.querySelector('[data-map="one"]'));
    expect(text()).toContain("choose “Make a copy to change”");
    for (const name of ["Edit map", "Add another map", "Leave out of the PDF", /^Remove/]) expect(button(name)).toBeUndefined();
  });

  it("a map for another proposal leads there, and its card shows it", async () => {
    const [here, there] = [await site("Birch Street Diner"), await site("Meridian Works")];
    window.history.replaceState(null, "", `/Aa/proposal?id=${here.id}&step=3`);
    await show(<Screen id={here.id} />);
    await press("Create map");
    await init();
    expect((await done(there.id, receiving({ id: "map-9" }))).error).toBeUndefined();
    await editor({ kind: "ps:close" });
    await until(() => window.location.search === `?id=${there.id}&step=3`);
    expect(mapsOf(await stored(here.id))).toHaveLength(0);
    await act(async () => root!.render(<ToastProvider><Screen id={there.id} /></ToastProvider>));
    const row = await until(() => document.querySelector('[data-map="map-9"]'));
    await until(() => row.className.includes("bg-ok"));
  });
});

describe("the editor's window", () => {
  it("is told which AI answers, once the app knows it", async () => {
    await updateSettings((s) => {
      s.ai.use = "openai";
      setAccess(s, "openai", { key: ["sk", "proj", "x"].join("-"), consent: true });
    });
    const p = await site("Meridian Works");
    await show(<MapEditor proposalId={p.id} onClose={() => {}} />);
    const told = await init();
    expect([told.ai, told.aiName]).toEqual([true, "OpenAI"]);
  });

  it("Back closes it and nothing else, and a reload opens it again", async () => {
    const p = await site("Meridian Works", [receiving({ id: "one" })]);
    window.history.replaceState(null, "", `/Aa/proposal?id=${p.id}&step=3`);
    await show(<Screen id={p.id} />);
    await press("Edit map");
    await init();
    await act(async () => window.history.back());
    await until(() => !dialog());
    expect(window.location.search).toBe(`?id=${p.id}&step=3`);
    // The address of an open map, as a reload finds it.
    await act(async () => root!.unmount());
    window.history.replaceState(null, "", `/Aa/proposal?id=${p.id}&step=3&map=one`);
    received = [];
    await show(<Screen id={p.id} />);
    expect((await init()).mapId).toBe("one");
    // There is no page of its own to go back to now, so closing only cleans the address.
    const pages = window.history.length;
    await editor({ kind: "ps:close" });
    await until(() => !dialog());
    expect([window.location.search, window.history.length]).toEqual([`?id=${p.id}&step=3`, pages]);
  });

  it("says when another window changed the proposal, and opens again from what is stored now", async () => {
    const p = await site("Meridian Works");
    await show(<Screen id={p.id} />);
    await press("Create map");
    await init();
    // Two windows never save in the same millisecond.
    await new Promise((r) => setTimeout(r, 3));
    await saveProposal({ ...(await stored(p.id)), internalNotes: "Changed elsewhere" });
    expect((await done(p.id, receiving({ id: "map-1" }))).error).toMatch(/changed after you opened the map/);
    expect(mapsOf(await stored(p.id))).toHaveLength(0);
    // The device had no room for the editor's copy. Nothing is promised then, and no button throws the drawing away.
    expect(text()).toContain("This proposal was changed in another window. Choose another one for this drawing, or close the map and open it again.");
    expect(text()).not.toMatch(/kept|Open again/);
    localStorage.setItem(`ops-map-draft:${p.id}:new`, "{}");
    expect((await done(p.id, receiving({ id: "map-1" }))).error).toMatch(/changed after you opened the map/);
    expect(text()).toContain("Open the map again to go on. Your drawing is kept.");
    received = [];
    await press("Open again");
    await init();
    expect(text()).not.toContain("changed in another window");
    expect((await done(p.id, receiving({ id: "map-1" }))).error).toBeUndefined();
    const now = await stored(p.id);
    expect([mapsOf(now).length, now.internalNotes]).toEqual([1, "Changed elsewhere"]);
  });

  it("a map or a proposal that is gone, and a page that never comes, are said plainly", async () => {
    const p = await site("Meridian Works");
    const closed = vi.fn();
    await show(<MapEditor proposalId={p.id} mapId="gone" onClose={closed} />);
    await until(() => text().includes("This map is no longer in the proposal."));
    await press("Close", dialog()!);
    expect(closed).toHaveBeenCalledWith(null);
    await act(async () => root!.unmount());
    // The setting for the AI and the list of proposals have to come first, then the clock runs.
    await show(<MapEditor proposalId={p.id} onClose={closed} />);
    await until(frame);
    vi.useFakeTimers();
    try {
      await act(async () => root!.render(<ToastProvider><MapEditor key="again" proposalId={p.id} onClose={closed} /></ToastProvider>));
      for (let i = 0; i < 60 && !text().includes("didn’t open"); i++) await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    } finally {
      vi.useRealTimers();
    }
    expect(text()).toContain("The map editor didn’t open. Check your connection and try again. Your proposal is saved.");
    await press("Try again");
    await init();
    expect(text()).not.toContain("didn’t open");
  });
});

describe("all maps on one page", () => {
  beforeEach(() => window.history.replaceState(null, "", "/Aa/maps"));

  it("says in one sentence what it is for while there are none", async () => {
    await site("Birch Street Diner");
    await show(<MapsPage />);
    await until(() => text().includes("No maps yet"));
    expect(text()).toContain("Draw a site, mark where each device stands, and add the map to a proposal as extra pages for the customer.");
    await press("New map");
    expect(window.location.search).toBe("?map=new");
    const told = await init();
    // Nothing is chosen for the rep.
    expect([told.proposalId, told.mapId]).toEqual([undefined, undefined]);
  });

  it("lists the proposals with maps, the newest first, without archived ones, and closed ones without a way to edit", async () => {
    const old = await site("Birch Street Diner", [receiving({ id: "a" })]);
    await site("No map here");
    await site("Put away", [receiving({ id: "b" })], { status: "archived" });
    const sent = await site("Meridian Works", [receiving({ id: "c" }), perimeter({ id: "d" })], { status: "sent" });
    await show(<MapsPage />);
    const cards = await until(() => (document.querySelectorAll("section").length === 2 ? [...document.querySelectorAll("section")] : null));
    expect(cards.map((c) => c.getAttribute("aria-label"))).toEqual(["Meridian Works", "Birch Street Diner"]);
    await until(() => document.querySelectorAll("img").length === 3);
    expect(cards.map((c) => [...c.querySelectorAll("img")].map((i) => i.getAttribute("alt")))).toEqual([["Map of Receiving suite", "Map of Building perimeter"], ["Map of Receiving suite"]]);
    expect(cards.map((c) => c.querySelector("a")!.getAttribute("href"))).toEqual([`/proposal?id=${sent.id}&step=7`, `/proposal?id=${old.id}&step=7`]);
    expect(cards[0].textContent).toContain("This proposal was sent. In the Review step, set it back to Draft");
    expect(button("Edit map", cards[0])).toBeUndefined();
    await press("Edit map", cards[1]);
    expect(window.location.search).toBe(`?map=a&of=${old.id}`);
    expect(await init()).toMatchObject({ proposalId: old.id, mapId: "a" });
  });

  it("a new map goes to the proposal the rep picks, and that proposal opens", async () => {
    const [older] = [await site("Birch Street Diner"), await site("Meridian Works")];
    await show(<MapsPage />);
    await press("New map");
    await init();
    expect((await done(older.id, receiving({ id: "map-3" }))).error).toBeUndefined();
    await editor({ kind: "ps:close" });
    await until(() => window.location.search === `?id=${older.id}&step=7`);
    expect(mapsOf(await stored(older.id)).map((m) => m.id)).toEqual(["map-3"]);
  });
});
