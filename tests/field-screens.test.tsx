// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { readdirSync, readFileSync } from "node:fs";
import { act, useSyncExternalStore, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FieldPage from "@/app/field/page";
import Dashboard from "@/app/page";
import SettingsPage from "@/app/settings/page";
import { Rail } from "@/components/desktop/Rail";
import { AppShell } from "@/components/shell/AppShell";
import { ToastProvider } from "@/components/shell/Toast";
import { setAccess } from "@/lib/ai/who";
import { db, ensureSeeded, saveProposal, setDB, StudioDB, updateSettings } from "@/lib/db";
import { fieldOwn } from "@/lib/field/setup";
import type { Proposal } from "@/lib/types";
import { deviceProgram, proposalWith } from "./helpers";

/** The app around Field Intelligence. The workspace itself is a stand-in here: the tests say what it would send. Every site is made up. */

vi.mock("@/lib/field/records", () => ({ copies: async () => ({ health: { state: "MI", date: "2026-12-18" }, bids: { date: "2026-12-30" } }), food: vi.fn(), health: vi.fn(), bids: vi.fn(), renewals: vi.fn(), national: vi.fn(), property: vi.fn() }));
vi.mock("@/lib/field/records/copies", () => ({ copy: async () => ({ made: "2026-12-31", files: { care: { date: "2026-12-18" }, notices: { date: "2026-12-30" } } }) }));
const research = vi.hoisted(() => ({ siteBrief: vi.fn(), radarScan: vi.fn(), findDocuments: vi.fn() }));
vi.mock("@/lib/field/research", () => ({ ...research, COST: { scan: "Usually 30 cents.", brief: "Usually 20 cents.", documents: "Usually 10 cents." } }));
// Like the app's router: the address changes, and whoever reads it is told.
const told = new Set<() => void>();
const go = (how: "pushState" | "replaceState") => (to: string) => window.history[how](null, "", to);
const listen = (f: () => void) => (told.add(f), () => void told.delete(f));
const pushed = vi.fn();
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(listen, () => window.location.search, () => "")),
  usePathname: () => useSyncExternalStore(listen, () => window.location.pathname, () => "/"),
  useRouter: () => ({ push: (to: string) => (pushed(to), go("pushState")(to)), replace: go("replaceState"), back: () => window.history.back() }),
}));
/** The real router draws a new address a moment later, and two changes in that moment are drawn as one. */
let lazy = false;
const tellAll = () => void (lazy ? setTimeout(() => told.forEach((f) => f()), 30) : told.forEach((f) => f()));
for (const how of ["pushState", "replaceState"] as const) {
  const real = window.history[how].bind(window.history);
  window.history[how] = (...x) => (real(...x), tellAll());
}
window.addEventListener("popstate", tellAll);
// Newer browsers give back a promise here. An effect that hands it on to React brings the page down when it closes.
Element.prototype.scrollIntoView = vi.fn(async () => {}) as never;
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
const show = async (ui: ReactNode) => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<ToastProvider>{ui}</ToastProvider>));
};
const wait = (ms = 10) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const until = async <T,>(what: () => T | null | undefined | false): Promise<T> => {
  for (let i = 0; i < 200; i++) {
    const x = what();
    if (x) return x;
    await wait();
  }
  throw new Error(`It never happened: ${what}\n${document.body.textContent!.slice(0, 900)}`);
};
const text = () => document.body.textContent!.replace(/\s+/g, " ");
const button = (name: string | RegExp, within: ParentNode = document) => [...within.querySelectorAll<HTMLButtonElement>("button")].find((b) => (typeof name === "string" ? (b.getAttribute("aria-label") ?? b.textContent!.trim()) === name : name.test(b.getAttribute("aria-label") ?? b.textContent!)));
const press = async (name: string | RegExp, within?: ParentNode) => {
  const b = await until(() => button(name, within));
  await act(async () => b.click());
};
const dialog = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) => document.getElementById(d.getAttribute("aria-labelledby") ?? "")?.textContent === name) ?? null;
const at = () => window.location.pathname + window.location.search;

/** What the workspace does on the other side of the frame. */
const frame = () => document.querySelector<HTMLIFrameElement>('iframe[title="Field Intelligence"]');
let received: Record<string, unknown>[] = [];
const says = async (data: object) => {
  const f = await until(frame);
  f.contentWindow!.postMessage = ((m: Record<string, unknown>) => void received.push(m)) as never;
  await act(async () => {
    window.dispatchEvent(new MessageEvent("message", { data: { channel: "intel:1", ...data }, origin: window.location.origin, source: f.contentWindow }));
    await new Promise((r) => setTimeout(r, 5));
  });
};
const answered = (what: string) => until(() => received.find((m) => m.action === what));
const open = async (to = "/field?view=radar") => {
  window.history.replaceState(null, "", to);
  await show(<FieldPage />);
  await says({ action: "ready" });
  return answered("configure");
};
const BIRCH = "120 Birch St, Detroit, MI 48201";
const note = { action: "handoff", id: "n1", input: { address: BIRCH, site: "Birch Street Diner", notes: "Door gap at the dock." } };
const SHEET = "Add your notes to a proposal", LEAVE = "Your notes aren’t in a proposal yet";
const site = async (name: string, line1: string, over: Partial<Proposal> = {}) => {
  const p = proposalWith(deviceProgram(6, 12));
  p.customer.name = p.property.name = name;
  p.property.address = { line1, city: "Detroit", state: "MI", zip: "48201" };
  return saveProposal({ ...p, ...over });
};
const notes = async (id: string) => (await db().proposals.get(id))!.internalNotes;

beforeEach(async () => {
  received = [];
  pushed.mockClear();
  window.history.replaceState(null, "", "/");
  setDB(new StudioDB(`field-screens-${Math.random()}`));
  await ensureSeeded();
});
afterEach(async () => {
  lazy = false;
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.unstubAllEnvs();
});

describe("the ways in", () => {
  const rail = async (path: string) => {
    await act(async () => root?.unmount());
    document.body.innerHTML = "";
    await show(<Rail at="pages" path={path} frame={null} current={{ id: "p1", name: "Birch Street Diner", negotiable: true }} residential={null} name="" title="" />);
    return [...document.querySelectorAll<HTMLAnchorElement>(".psx-rail a:not(.psx-brand)")];
  };
  const names = (list: HTMLAnchorElement[]) => list.map((a) => a.textContent!.trim());
  const marked = (list: HTMLAnchorElement[]) => list.filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.getAttribute("href"));
  const TODAY = ["New proposal", "Dashboard", "Pest Intelligence", "Estimates", "Placement maps", "Library", "Knowledge", "Proposal review", "Profitability", "Negotiation", "Operations handoff", "Settings"];
  const TOOLS = ["Opportunity Radar", "Site Intelligence", "Reports & bids"];

  it("the computer's menu has a group of three between the workspace and the open account, and marks the open one", async () => {
    window.history.replaceState(null, "", "/field?view=site&address=x");
    const all = await rail("/field");
    expect(names(all)).toEqual([...TODAY.slice(0, 7), ...TOOLS, ...TODAY.slice(7)]);
    expect(marked(all)).toEqual(["/field?view=site"]);
    // On another page none of the three is marked, whatever stands in the address.
    expect(marked(await rail("/library"))).toEqual(["/library"]);
  });

  it("the home page of a phone and a tablet has one card with the three next to Placement maps", async () => {
    await show(<Dashboard />);
    const card = await until(() => document.querySelector('section[aria-label="Field Intelligence"]'));
    expect([...card.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Opportunity Radar", "/field?view=radar"], ["Site Intelligence", "/field?view=site"], ["Reports & bids", "/field?view=field"]]);
    expect(card.previousElementSibling?.textContent).toContain("Placement maps");
  });

  it("with the switch off the menu, the home page and Settings are the ones of today, and an old link says why", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIELD_INTELLIGENCE", "off");
    expect(names(await rail("/field"))).toEqual(TODAY);
    expect(document.body.innerHTML).not.toMatch(/field/i);
    await show(<Dashboard />);
    await until(() => text().includes("Placement maps"));
    expect(text()).not.toContain("Field Intelligence");
    await act(async () => root!.render(<ToastProvider><SettingsPage /></ToastProvider>));
    await until(() => text().includes("Your master memory"));
    expect(text()).not.toMatch(/Field Intelligence|Companion server/);
    window.history.replaceState(null, "", "/field?view=radar");
    await act(async () => root!.render(<ToastProvider><FieldPage /></ToastProvider>));
    expect(text()).toContain("Field Intelligence is switched off");
    expect(frame()).toBeNull();
  });
});

describe("Residential", () => {
  it("keeps the menu it has, on every device", async () => {
    window.history.replaceState(null, "", "/residential");
    await show(<AppShell>{null}</AppShell>);
    await until(() => document.querySelector("aside nav"));
    expect([...document.querySelectorAll("aside a")].map((a) => a.textContent!.trim())).toEqual(["New Proposal", "Dashboard", "Estimates", "Pest Intelligence", "Residential", "Library", "Knowledge", "Settings"]);
    expect([...document.querySelectorAll('nav[aria-label="Primary"] a')].map((a) => a.textContent!.trim() || a.getAttribute("aria-label"))).toEqual(["Dashboard", "Estimates", "New proposal", "Library", "Knowledge"]);
    expect(document.querySelector(".field-group, .psx-rail")).toBeNull();
  });
  it("has nothing of it in its files", () => {
    const files = ["src/app/residential", "src/components/residential", "src/lib/residential"].flatMap((d) => readdirSync(d).map((f) => `${d}/${f}`));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/lib\/field|components\/field|intelligence\//);
  });
});

describe("opening", () => {
  it("says what happens, then shows the workspace, and tells it what it can use", async () => {
    window.history.replaceState(null, "", "/field?view=field");
    await show(<FieldPage />);
    await until(frame);
    expect(text()).toContain("Opening Reports & bids");
    expect(text()).toContain("Nothing is searched yet.");
    expect(frame()!.src).toMatch(/\/intelligence\/index\.html\?ps=1$/);
    expect(document.querySelector("main")!.getAttribute("aria-busy")).toBe("true");
    await says({ action: "ready" });
    expect(await answered("configure")).toMatchObject({ view: "field", configured: false, ai: "", research: "ask", field: true, renewals: true, sam: true, us: true, handoff: true, companion: false, copies: { health: { state: "MI", date: "2026-12-18" }, bids: { date: "2026-12-30" } } });
    await until(() => !text().includes("Opening"));
    expect(document.querySelector("main")!.getAttribute("aria-busy")).toBe("false");
    // There is no second header of the app above the workspace's own.
    expect(document.querySelector("header")).toBeNull();
  });

  it("names the AI that is connected, and none while lookups are switched off", async () => {
    await updateSettings((s) => setAccess(s, "claude", { key: "sk-ant-test", consent: true }));
    expect(await open()).toMatchObject({ configured: true, ai: "Claude", cost: { scan: "Usually 30 cents.", brief: "Usually 20 cents.", documents: "Usually 10 cents." } });
    await act(async () => root!.unmount());
    document.body.innerHTML = "";
    received = [];
    await updateSettings((s) => void (s.ai.researchEnabled = false));
    expect(await open()).toMatchObject({ configured: false, ai: "" });
  });

  it("when the page doesn't come there is a plain message, a way back and another try", async () => {
    window.history.replaceState(null, "", "/field?view=radar");
    await show(<FieldPage />);
    const f = await until(frame);
    await act(async () => {
      f.dispatchEvent(new Event("load"));
      await new Promise((r) => setTimeout(r, 1100));
    });
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("Field Intelligence didn’t open. Check your connection and try again.");
    await press("Try again");
    expect(text()).toContain("Opening Opportunity Radar");
    expect(document.querySelectorAll("iframe")).toHaveLength(1);
    await says({ action: "ready" });
    await until(() => !text().includes("Opening"));
  });

  it("the way back leads to the start page", async () => {
    window.history.replaceState(null, "", "/field?view=radar");
    await show(<FieldPage />);
    const f = await until(frame);
    await act(async () => {
      f.dispatchEvent(new Event("load"));
      await new Promise((r) => setTimeout(r, 1100));
    });
    await press("Back to the start page");
    expect(pushed).toHaveBeenCalledWith("/");
  });
});

describe("moving", () => {
  const state = (view: string, address = "", unsaved = false) => says({ action: "state", view, address, unsaved });
  const shown = () => received.filter((m) => m.action === "show").map((m) => [m.view, m.address]);

  it("the page's address follows the workspace, and Back leads through it", async () => {
    await open();
    await state("radar");
    const steps = window.history.length;
    await state("site", BIRCH);
    expect(at()).toBe(`/field?view=site&address=${encodeURIComponent(BIRCH)}`);
    await state("site", "9 Harbor Rd, Romulus, MI");
    await state("field");
    expect(at()).toBe("/field?view=field");
    expect(window.history.length).toBe(steps + 3);
    expect(shown()).toEqual([]);
    await act(async () => window.history.back());
    await until(() => at().includes("Harbor"));
    await until(() => shown().length === 1);
    expect(shown()).toEqual([["site", "9 Harbor Rd, Romulus, MI"]]);
    // What the workspace answers to that is no new step.
    await state("site", "9 Harbor Road, Romulus, MI 48174");
    expect(at()).toContain("Harbor%20Road");
    expect(window.history.length).toBe(steps + 3);
  });

  it("Back right after a step leads back too, although the step was never drawn", async () => {
    await open();
    await state("radar");
    const f = frame()!;
    lazy = true;
    await act(async () => {
      window.dispatchEvent(new MessageEvent("message", { data: { channel: "intel:1", action: "state", view: "site", address: BIRCH }, origin: window.location.origin, source: f.contentWindow }));
      const back = new Promise((r) => window.addEventListener("popstate", r, { once: true }));
      window.history.back();
      await back;
    });
    await wait(60);
    lazy = false;
    expect(at()).toBe("/field?view=radar");
    expect(shown()).toEqual([["radar", undefined]]);
  });

  it("a word from just before Back doesn't undo it", async () => {
    await open();
    await state("radar");
    await state("site", BIRCH);
    const steps = window.history.length;
    await act(async () => window.history.back());
    await until(() => shown().length === 1);
    await state("site", BIRCH, true);
    expect(at()).toBe("/field?view=radar");
    await state("radar", "", true);
    expect(at()).toBe("/field?view=radar");
    expect(window.history.length).toBe(steps);
    // What the rep does afterwards counts again.
    await state("field");
    expect(at()).toBe("/field?view=field");
  });

  it("the menu switches the tool without loading the workspace again", async () => {
    await open();
    await state("radar");
    const before = frame();
    await act(async () => go("pushState")("/field?view=field"));
    expect(shown()).toEqual([["field", undefined]]);
    await state("field");
    expect(frame()).toBe(before);
    expect(at()).toBe("/field?view=field");
  });

  it("a reload or a link with an address opens that site, and keeps it while it is looked up", async () => {
    const to = `/field?view=site&address=${encodeURIComponent(BIRCH)}`;
    expect(await open(to)).toMatchObject({ view: "site", address: BIRCH });
    await state("site");
    expect(at()).toBe(to);
    await state("site", `${BIRCH}-1234`);
    expect(at()).toContain("48201-1234");
    expect(window.history.length).toBeGreaterThan(0);
  });

  it("an address that asks for nothing known opens the radar", async () => {
    expect(await open("/field?view=settings&address=x")).toMatchObject({ view: "radar" });
    expect(received[0]).not.toHaveProperty("address");
  });
});

describe("leaving with notes that are in no proposal", () => {
  const typed = async () => {
    window.history.replaceState(null, "", "/library");
    window.history.pushState(null, "", "/field?view=radar");
    await show(<FieldPage />);
    await says({ action: "ready" });
    await answered("configure");
    await says({ action: "state", view: "radar", address: "", unsaved: false });
    await says({ action: "state", view: "site", address: BIRCH, unsaved: true });
  };
  const link = () => {
    const a = document.body.appendChild(document.createElement("a"));
    a.href = "/library";
    a.textContent = "Library";
    const gone = vi.fn((e: Event) => e.preventDefault());
    a.addEventListener("click", gone);
    return { a, gone };
  };

  it("a link asks first. Stay stays, and leaving goes where the link leads", async () => {
    await typed();
    const { a, gone } = link();
    await act(async () => a.click());
    expect(text()).toContain(`Stay to add what you wrote about ${BIRCH} to a proposal, or to copy it.`);
    expect(gone).not.toHaveBeenCalled();
    await press("Stay", dialog(LEAVE)!);
    expect(dialog(LEAVE)).toBeNull();
    await act(async () => a.click());
    await press("Leave", dialog(LEAVE)!);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("Back asks first and the page keeps its address", async () => {
    await typed();
    await act(async () => window.history.go(-2));
    await until(() => dialog(LEAVE));
    expect(at()).toBe(`/field?view=site&address=${encodeURIComponent(BIRCH)}`);
    expect(frame()).toBeTruthy();
    await press("Stay", dialog(LEAVE)!);
    expect(frame()).toBeTruthy();
  });

  it("closing the window asks, and nothing asks once the notes are saved", async () => {
    await typed();
    const unload = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(unload()).toBe(false);
    await says({ action: "state", view: "site", address: BIRCH, unsaved: false });
    expect(unload()).toBe(true);
    const { a, gone } = link();
    await act(async () => a.click());
    expect(dialog(LEAVE)).toBeNull();
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("asks while paid research runs, and stops it when the rep leaves", async () => {
    await updateSettings((s) => setAccess(s, "claude", { key: "sk-ant-test", consent: true }));
    let stopped = false;
    research.siteBrief.mockImplementationOnce((_x: unknown, { signal }: { signal: AbortSignal }) => new Promise((_, no) => signal.addEventListener("abort", () => ((stopped = true), no(new Error("aborted"))))));
    await open();
    await says({ action: "site", id: "s1", input: { address: BIRCH } });
    const { a, gone } = link();
    await act(async () => a.click());
    expect(text()).toContain("Claude is still searching. If you leave, the search stops, and what it has done so far may be on your bill.");
    expect([gone.mock.calls.length, stopped]).toEqual([0, false]);
    await press("Stop and leave", dialog("Leave and stop the search?")!);
    expect(gone).toHaveBeenCalledTimes(1);
    await act(async () => root!.unmount());
    expect(stopped).toBe(true);
    root = createRoot(document.createElement("div"));
  });

  it("the workspace's own way out asks too", async () => {
    await typed();
    await says({ action: "close" });
    expect(dialog(LEAVE)).toBeTruthy();
    expect(frame()).toBeTruthy();
    await press("Leave", dialog(LEAVE)!);
    expect(pushed).toHaveBeenCalledWith("/");
  });
});

describe("notes into a proposal", () => {
  const row = (name: string) => until(() => [...document.querySelectorAll<HTMLLabelElement>('[role="dialog"] label')].find((l) => l.textContent!.includes(name)));
  const choose = async (name: string) => {
    const l = await row(name);
    await act(async () => l.querySelector("input")!.click());
  };
  const confirm = () => button(/(?:Add to internal notes|Start the draft)\s*$/, dialog(SHEET)!)!;
  const result = () => received.find((m) => m.action === "result");
  const type = async (words: string) => {
    const box = dialog(SHEET)!.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, words);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("shows only what the rep wrote, chooses nothing, and saves after a choice and a tap", async () => {
    const mine = await site("Birch Street Diner", "120 Birch Street");
    const other = await site("Harbor Foods", "9 Harbor Rd");
    await open();
    await says(note);
    await until(() => dialog(SHEET));
    await row("Birch Street Diner");
    expect(dialog(SHEET)!.querySelector("textarea")!.value).toBe("Door gap at the dock.");
    expect(confirm().disabled).toBe(true);
    expect(text()).toContain("This address");
    await choose("Birch Street Diner");
    expect(text()).not.toContain("This proposal is for another address");
    await type("Door gap at the dock, about an inch.");
    // Two quick taps are one save.
    await act(async () => (confirm().click(), confirm().click()));
    await until(result);
    expect(result()).toMatchObject({ id: "n1", result: { ok: true } });
    expect(dialog(SHEET)).toBeNull();
    expect((await notes(mine.id)).match(/about an inch/g)).toHaveLength(1);
    expect(await notes(other.id)).toBe("");
    expect(await db().proposals.count()).toBe(2);
    expect(text()).toContain("Notes added to Birch Street Diner.");
  });

  it("another address is a warning, not a wall", async () => {
    const other = await site("Harbor Foods", "9 Harbor Rd");
    await open();
    await says(note);
    await choose("Harbor Foods");
    expect(text()).toContain("This proposal is for another address");
    expect(confirm().disabled).toBe(false);
    await act(async () => confirm().click());
    await until(result);
    expect(await notes(other.id)).toContain("Door gap");
  });

  it("Cancel saves nothing and says so to the workspace", async () => {
    const mine = await site("Birch Street Diner", "120 Birch Street");
    await open();
    await says(note);
    await choose("Birch Street Diner");
    await press("Cancel", dialog(SHEET)!);
    await until(result);
    expect(result()).toMatchObject({ result: { ok: false } });
    expect(await notes(mine.id)).toBe("");
  });

  it("starts a draft for a new site with one tap on the button", async () => {
    await open();
    await says(note);
    await choose("New proposal for this site");
    await act(async () => (confirm().click(), confirm().click()));
    await until(result);
    const all = await db().proposals.toArray();
    expect(all.map((p) => [p.customer.name, p.property.address.line1, p.status])).toEqual([["Birch Street Diner", "120 Birch St", "draft"]]);
  });

  it("a proposal that changed in the meantime is said, the text stays, and the next tap works", async () => {
    const mine = await site("Birch Street Diner", "120 Birch Street");
    await open();
    await says(note);
    await choose("Birch Street Diner");
    await type("Door gap at the dock, about an inch.");
    await db().proposals.update(mine.id, { updatedAt: "2027-01-01T00:00:00.000Z" });
    await act(async () => confirm().click());
    await until(() => document.querySelector('[role="dialog"] [role="alert"]'));
    expect(text()).toContain("This proposal changed in another window");
    expect(result()).toBeUndefined();
    expect(dialog(SHEET)!.querySelector("textarea")!.value).toBe("Door gap at the dock, about an inch.");
    await until(() => !confirm().disabled);
    await act(async () => confirm().click());
    await until(result);
    expect(result()).toMatchObject({ result: { ok: true } });
    expect(await notes(mine.id)).toContain("about an inch");
  });

  it("a save that fails keeps the text, and a sold proposal isn't offered", async () => {
    const mine = await site("Birch Street Diner", "120 Birch Street");
    await site("Sold here", "120 Birch Street", { sold: { version: 1, key: "k", at: "2026-12-01", versionId: "v" } });
    await open();
    await says(note);
    await choose("Birch Street Diner");
    expect(text()).toContain("Sold here is sold");
    expect([...document.querySelectorAll('[role="dialog"] label')].some((l) => l.textContent!.includes("Sold here"))).toBe(false);
    const put = vi.spyOn(db().proposals, "put").mockRejectedValueOnce(new Error("REDACT"));
    await act(async () => confirm().click());
    await until(() => document.querySelector('[role="dialog"] [role="alert"]'));
    expect(text()).toContain("Your notes couldn’t be saved. They are still here. Try again.");
    expect(text()).not.toContain("REDACT");
    put.mockRestore();
    expect(await notes(mine.id)).toBe("");
    await until(() => !confirm().disabled);
    await act(async () => confirm().click());
    await until(result);
    expect(await notes(mine.id)).toContain("Door gap");
  });
});

describe("Settings", () => {
  const toggle = () => [...document.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find((b) => document.querySelector(`label[for="${b.id}"]`)?.textContent!.includes("Research a site when I open its brief"));
  const fill = async (label: string, value: string) => {
    const box = await until(() => [...document.querySelectorAll("label")].find((l) => l.textContent!.startsWith(label))?.querySelector("input"));
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, value);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("research starts by itself only when the rep turns it on, which needs an AI", async () => {
    await show(<SettingsPage />);
    const off = await until(toggle);
    expect([off.getAttribute("aria-checked"), off.disabled]).toEqual(["false", true]);
    expect(text()).toContain("Research needs Claude, and it isn’t connected.");
    await act(async () => void (await updateSettings((s) => setAccess(s, "claude", { key: "sk-ant-test", consent: true }))));
    await until(() => !toggle()!.disabled);
    expect(text()).toContain("Research uses Claude, on your own account.");
    await act(async () => toggle()!.click());
    await until(() => toggle()!.getAttribute("aria-checked") === "true");
    expect((await fieldOwn()).research).toBe("auto");
  });

  it("says of which day the agency copies are", async () => {
    await show(<SettingsPage />);
    await until(() => text().includes("Copy of Dec 30, 2026"));
    expect(text()).toContain("Nursing homes and hospitalsCopy of Dec 18, 2026");
    expect(text()).not.toContain("Assisted living");
  });

  it("a companion server is kept only once it has answered, and can be tested and removed", async () => {
    const answers = [{ status: 401, body: { error: "x" } }, { status: 200, body: { sam: true, field: true } }, { status: 200, body: { sam: true, field: true } }];
    const asked = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (!String(url).startsWith("https://companion.example")) throw new TypeError("no network in tests");
      const { status, body } = answers.shift()!;
      return { ok: status < 400, status, json: async () => body } as Response;
    });
    await show(<SettingsPage />);
    await press(/^Companion server/);
    await fill("Address", "companion.example");
    await fill("Access code", "made-up-code");
    await press("Test and connect");
    await until(() => text().includes("doesn’t accept this access code"));
    expect((await fieldOwn()).companion).toBeNull();
    await press("Test and connect");
    await until(() => text().includes("Connected. Federal bids come straight from SAM.gov."));
    expect((await fieldOwn()).companion).toEqual({ url: "https://companion.example", code: "made-up-code" });
    expect(document.body.innerHTML).not.toContain("made-up-code");
    await press("Test the connection");
    await until(() => text().includes("Connected."));
    await press("Remove");
    await until(() => button("Test and connect"));
    expect((await fieldOwn()).companion).toBeNull();
    asked.mockRestore();
  });
});
