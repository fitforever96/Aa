import "fake-indexeddb/auto";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { db, importBackup, ensureSeeded, setDB, StudioDB } from "@/lib/db";
import { customerPriceMap } from "@/lib/engine/pricing";
import { mapChecks } from "@/lib/maps/check";
import { mapDrafts, soundMap, whyClosed } from "@/lib/maps/store";
import { handoffState } from "@/lib/ops/store";
import { PREVIEW, STORE } from "@/lib/preview";
import { runQC } from "@/lib/qc";
import { openQuestion } from "@/lib/quote/understood";
import type { Proposal } from "@/lib/types";

/** A preview stands next to the live app at the same address. These are its made-up proposals, and what keeps the two apart. */
const read = (f: string) => readFileSync(path.resolve("scripts/preview", f), "utf8");

it("the app itself is no preview and keeps its database", () => expect([PREVIEW, STORE]).toEqual([false, "orkin-proposal-studio"]));

describe("the made-up proposals", () => {
  const by = async (name: string) => (await db().proposals.toArray()).find((p) => p.customer.name === name)!;
  const cents = (p: Proposal) => Object.values(customerPriceMap(p));
  beforeEach(async () => {
    setDB(new StudioDB(`preview-${Math.random()}`));
    await ensureSeeded();
    await importBackup(JSON.parse(read("examples.json")), "merge");
  });

  it("are four, each for something else to try", async () => {
    const all = await db().proposals.orderBy("updatedAt").reverse().toArray();
    expect(all.map((p) => [p.customer.name, p.status, p.placementMaps?.length ?? 0])).toEqual([
      ["Meridian Works", "draft", 1],
      ["Birch Street Diner", "draft", 0],
      ["The Oaks Apartments", "draft", 2],
      ["Cedar Row Storage", "active", 0],
    ]);
    // A map can go into the first three. The last one is sold and says how to go on.
    expect((await mapDrafts()).map((d) => d.title)).toEqual(["Meridian Works", "Birch Street Diner", "The Oaks Apartments"]);
    const cedar = await by("Cedar Row Storage");
    expect(handoffState(cedar)).toBe("released");
    expect(whyClosed(cedar)).toContain("Make a copy to change");
    expect((await db().versions.where("proposalId").equals(cedar.id).toArray()).map((v) => v.id)).toContain(cedar.sold!.versionId);
  });
  it("have the prices that were asked for, nothing left open and no failed check", async () => {
    expect(cents(await by("Meridian Works"))).toEqual([24000, 0, 18000]);
    // One hour at the starting rate, and 30 doors at $20 with ten minutes for the shared rooms.
    expect(cents(await by("Birch Street Diner"))).toEqual([21000, 42000]);
    expect(cents(await by("The Oaks Apartments"))).toEqual([63500, 0, 31000]);
    expect(cents(await by("Cedar Row Storage"))).toEqual([16500, 0]);
    for (const p of await db().proposals.toArray()) {
      expect([p.customer.name, openQuestion(p)]).toEqual([p.customer.name, null]);
      expect([p.customer.name, runQC(p).filter((c) => c.status === "fail").map((c) => c.id)]).toEqual([p.customer.name, []]);
    }
  });
  it("have maps the app accepts as they are, with the devices of the quote on them", async () => {
    for (const name of ["Meridian Works", "The Oaks Apartments"]) {
      const p = await by(name);
      for (const m of p.placementMaps!) {
        const { savedAt, ...drawn } = m;
        expect(savedAt).toBeTruthy();
        expect(soundMap(m)).toEqual(drawn);
        expect(m.title).toBe(name);
      }
      expect(mapChecks(p).map((c) => [c.id, c.status])).toEqual([["map_count", "pass"], ["map_private", "pass"]]);
    }
  });
  it("belong to nobody: no settings, no key, only made-up numbers and addresses", () => {
    const text = read("examples.json");
    const { data } = JSON.parse(text);
    expect([data.settings, data.equipment, data.historical, data.capabilities, data.knowledge, data.assets, data.customers]).toEqual([[], [], [], [], [], [], []]);
    const phones = text.match(/\(\d{3}\) \d{3}-\d{4}/g)!;
    expect(new Set(phones).size).toBe(4);
    expect(phones.every((x) => / 555-01\d\d$/.test(x))).toBe(true);
    expect((text.match(/[\w.+-]+@[\w.-]+\w/g) ?? []).every((x) => x.endsWith("@example.com"))).toBe(true);
    expect(text).not.toMatch(/sk-|Mariner|requestIds|"accessToken":"./);
  });
});

describe("apart.js", () => {
  class Shelf {
    [key: string]: unknown;
    getItem(k: string) {
      return Object.hasOwn(this, k) ? (this[k] as string) : null;
    }
    setItem(k: string, v: string) {
      this[k] = String(v);
    }
    removeItem(k: string) {
      delete this[k];
    }
  }
  const live = () => Object.assign(new Shelf(), { "ops-ui-sound": "off", "workspace:proposal": "pro_real" });
  /** A page of the preview, in a browser where the rep's own app has been. */
  function page(over: { kept?: Record<string, Set<string>>; watched?: boolean } = {}) {
    class Factory extends IDBFactory {}
    const indexedDB = new Factory();
    const raw = { open: indexedDB.open.bind(indexedDB) as IDBFactory["open"] };
    const local = live();
    const session = live();
    const window: Record<string, unknown> & { localStorage: Storage; sessionStorage: Storage; settingsOfTheApp?: () => Promise<unknown> } = { localStorage: local as never, sessionStorage: session as never };
    const later: (() => void)[] = [];
    const caches = { keys: async () => Object.keys(over.kept ?? {}), open: async (n: string) => ({ delete: async (k: string) => over.kept![n].delete(k) }) };
    new Function("window", "IDBFactory", "indexedDB", "navigator", "location", "caches", "addEventListener", "setTimeout", read("apart.js"))(window, Factory, indexedDB, { serviceWorker: { controller: over.watched ? {} : null } }, { pathname: "/Aa/preview/maps" }, caches, (_: string, run: () => void) => run(), (run: () => void) => later.push(run));
    return { window, indexedDB, raw, local, session, later };
  }
  const opened = (ask: IDBOpenDBRequest, make?: (d: IDBDatabase) => void) =>
    new Promise<IDBDatabase>((yes, no) => {
      ask.onupgradeneeded = () => make?.(ask.result);
      ask.onsuccess = () => yes(ask.result);
      ask.onerror = () => no(ask.error);
    });
  const names = async (f: IDBFactory) => (await f.databases()).map((x) => x.name).sort();

  it("gives every database a name of its own, Residential's too, and never opens or deletes the app's", async () => {
    const { indexedDB, raw } = page();
    for (const n of ["orkin-proposal-studio", "orkin-residential"]) (await opened(raw.open(n))).close();
    for (const n of ["orkin-proposal-studio", "orkin-residential", "orkin-proposal-studio-preview"]) (await opened(indexedDB.open(n))).close();
    expect(await names(indexedDB)).toEqual(["orkin-proposal-studio", "orkin-proposal-studio-preview", "orkin-residential", "orkin-residential-preview"]);
    await new Promise((yes) => (indexedDB.deleteDatabase("orkin-residential").onsuccess = yes));
    expect(await names(indexedDB)).toEqual(["orkin-proposal-studio", "orkin-proposal-studio-preview", "orkin-residential"]);
  });
  it("reads the app's settings, and makes nothing where there is no app", async () => {
    const { indexedDB, raw, window } = page();
    expect(await window.settingsOfTheApp!()).toBeNull();
    expect(await names(indexedDB)).toEqual([]);
    const d = await opened(raw.open("orkin-proposal-studio", 10), (x) => void x.createObjectStore("settings", { keyPath: "id" }));
    const saved = { id: "settings", profile: { name: "Alex Example" }, ai: { apiKey: "made-up" } };
    await new Promise((yes) => (d.transaction("settings", "readwrite").objectStore("settings").put(saved).onsuccess = yes));
    d.close();
    expect(await window.settingsOfTheApp!()).toEqual(saved);
    expect((await indexedDB.databases())[0]).toEqual({ name: "orkin-proposal-studio", version: 10 });
    // An app that was opened for a moment only has no settings yet.
    const empty = page();
    (await opened(empty.raw.open("orkin-proposal-studio"))).close();
    expect(await empty.window.settingsOfTheApp!()).toBeNull();
  });
  it("reads the app's master memory, and leaves it as it is", async () => {
    const { raw, window } = page(), ask = () => (window as { memoryOfTheApp?: () => Promise<unknown> }).memoryOfTheApp!();
    expect(await ask()).toBeNull();
    const d = await opened(raw.open("orkin-proposal-studio", 10), (x) => void x.createObjectStore("knowledge", { keyPath: "id" }));
    expect(await ask()).toBeNull();
    const standard = { id: "doc_master_memory", text: "A made-up standard." }, all = () => d.transaction("knowledge", "readwrite").objectStore("knowledge");
    for (const x of [standard, { id: "doc_other", text: "Something else." }]) await new Promise((yes) => (all().put(x).onsuccess = yes));
    expect(await ask()).toEqual(standard);
    expect(await new Promise((yes) => { const r = all().getAll(); r.onsuccess = () => yes(r.result.length); })).toBe(2);
    d.close();
  });
  it("keeps small settings apart, also when everything is cleared", () => {
    const { window, local, session } = page();
    for (const [mine, theirs] of [[window.localStorage, local], [window.sessionStorage, session]] as const) {
      expect([mine.getItem("ops-ui-sound"), mine.length, mine.key(0)]).toEqual([null, 0, null]);
      mine.setItem("ops-ui-sound", "on");
      mine.setItem("workspace:proposal", "pro_made_up");
      mine.removeItem("workspace:proposal");
      expect([mine.getItem("ops-ui-sound"), mine.length, mine.key(0)]).toEqual(["on", 1, "ops-ui-sound"]);
      mine.clear();
      expect({ ...theirs }).toEqual({ "ops-ui-sound": "off", "workspace:proposal": "pro_real" });
    }
  });
  it("takes its own page out of what the app's service worker stored, and nothing else", async () => {
    const kept = { "ops-live": new Set(["/Aa/", "/Aa/maps", "/Aa/preview/maps"]), other: new Set(["/x"]) };
    const { later } = page({ kept, watched: true });
    expect(later.length).toBeGreaterThan(1);
    for (const run of later) run();
    await new Promise((yes) => setTimeout(yes, 20));
    expect([[...kept["ops-live"]], [...kept.other]]).toEqual([["/Aa/", "/Aa/maps"], ["/x"]]);
    expect(page({ kept }).later).toEqual([]);
  });
});

describe("the last step of a preview build", () => {
  /** A small build, finished the way scripts/build-pages.sh does it. */
  function finish(pages: Record<string, string>) {
    const at = mkdtempSync(path.join(tmpdir(), "preview-"));
    mkdirSync(path.join(at, "out/map-editor"), { recursive: true });
    cpSync("scripts/preview", path.join(at, "scripts/preview"), { recursive: true });
    for (const [f, html] of Object.entries({ "sw.js": "", ...pages })) writeFileSync(path.join(at, "out", f), html);
    execFileSync("node", ["scripts/preview/finish.mjs"], { cwd: at, stdio: "pipe" });
    return (f: string) => (existsSync(path.join(at, "out", f)) ? readFileSync(path.join(at, "out", f), "utf8") : null);
  }
  it("puts the separation before every other script, also in the map editor", () => {
    const out = finish({ "index.html": '<html><head><meta charSet="utf-8"/><script src="a.js"></script></head></html>', "map-editor/index.html": '<html><head><meta charset="utf-8">\n<script>x</script></head></html>' });
    for (const f of ["index.html", "map-editor/index.html"]) expect(out(f)).toMatch(/^<html><head><meta charset="utf-8"\/?><script>\(\(\) => \{[^]*orkin-proposal-studio[^]*\}\)\(\);<\/script>\s*<script/i);
    expect(out("sw.js")).toBeNull();
    expect(JSON.parse(out("preview-examples.json")!).data.proposals).toHaveLength(4);
  });
  it("stops when a page could run something before it", () => {
    expect(() => finish({ "index.html": "<html><head><title>x</title></head></html>" })).toThrow(/names are set/);
    expect(() => finish({ "index.html": '<html><head><script>x</script><meta charset="utf-8"></head></html>' })).toThrow(/names are set/);
  });
});
