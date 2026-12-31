// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HandoffSheet } from "@/components/ops/HandoffSheet";
import { ToastProvider } from "@/components/shell/Toast";
import { ensureSeeded, saveProposal, setDB, StudioDB } from "@/lib/db";
import { mapsOf, revisionOf, saveMap } from "@/lib/maps/store";
import type { PlacementMap } from "@/lib/maps/types";
import { confirmSale } from "@/lib/ops/store";
import type { Proposal } from "@/lib/types";
import { useProposal } from "@/lib/useProposal";
import { deviceProgram, proposalWith } from "./helpers";
import { perimeter, receiving } from "./maps";

/** What the branch gets on screen, and a proposal that is open in two windows. */

const made = vi.hoisted(() => ({ field: [] as { maps: string[]; sold: number | undefined }[], files: [] as string[] }));
vi.mock("@/lib/maps/pdf", () => ({ fieldPdf: async (p: Proposal) => (made.field.push({ maps: (p.placementMaps ?? []).map((m) => m.area), sold: p.sold?.version }), new Blob(["pdf"])) }));
vi.mock("@/lib/client", async (real) => ({ ...(await real<object>()), shareOrDownload: async (_: Blob, name: string) => (made.files.push(name), "downloaded") }));
Element.prototype.scrollIntoView = vi.fn();
window.scrollTo = vi.fn() as never;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let d: StudioDB;
let root: Root;
beforeEach(async () => {
  d = new StudioDB(`handoff-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
  made.field.length = made.files.length = 0;
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});
const show = async (ui: ReactNode) => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<ToastProvider>{ui}</ToastProvider>));
};
const until = async <T,>(what: () => T | Promise<T>): Promise<NonNullable<T>> => {
  for (let i = 0; i < 300; i++) {
    const x = await what();
    if (x) return x;
    await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  }
  throw new Error(`It never happened: ${what}\n${document.body.textContent!.slice(0, 800)}`);
};
const button = (name: RegExp) => [...document.querySelectorAll("button")].find((b) => name.test(b.textContent ?? ""));
const quote = async (...maps: PlacementMap[]) => {
  let p = await saveProposal(proposalWith(deviceProgram(0, 6, { kind: "monthly" })));
  for (const map of maps) p = await saveMap({ proposalId: p.id, expectedRevision: revisionOf(p), map });
  return p;
};

describe("the handoff on screen", () => {
  const sheet = (p: Proposal) => show(<HandoffSheet proposal={p} update={() => {}} commit={(run) => run()} held={null} onClose={() => {}} />);

  it("offers the technician's map of what was sold, whatever the proposal holds now", async () => {
    const p = await quote(receiving(), perimeter());
    const sold = await confirmSale(p.id);
    await sheet({ ...sold, placementMaps: [perimeter({ area: "Changed later" })] });
    const get = await until(() => button(/Get the technician’s map/));
    expect(document.body.textContent).toMatch(/2 maps with 12 points, each with its position, group and note\. From version 1, as it was sold\. The customer never gets this file\./);
    expect(document.body.textContent).toMatch(/Receiving suite, 6 points\..*Building perimeter, 6 points\./);
    expect(document.body.textContent).not.toContain("Changed later");
    await act(async () => get.click());
    await until(() => made.files.length);
    expect(made).toEqual({ field: [{ maps: ["Receiving suite", "Building perimeter"], sold: 1 }], files: ["INTERNAL_Test_Customer_technician_map_v1.pdf"] });
  });

  it("shows the proposal's own maps before a sale, and nothing about maps when there are none", async () => {
    await sheet(await quote(receiving()));
    await until(() => button(/Get the technician’s map/));
    expect(document.body.textContent).toMatch(/1 map with 6 points/);
    expect(document.body.textContent).not.toMatch(/as it was sold/);
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    await sheet(await quote());
    await until(() => document.querySelector("[data-testid=kickoff]"));
    expect(document.body.textContent).not.toMatch(/\bmaps?\b/i);
  });
});

describe("a proposal that is open in another window", () => {
  let screen: ReturnType<typeof useProposal>;
  const Open = ({ id }: { id: string }) => {
    screen = useProposal(id);
    return null;
  };
  const stored = async (id: string) => (await d.proposals.get(id))!;

  it("takes over a map that was drawn elsewhere, and the next edit here doesn't put the old state back", async () => {
    const p = await quote();
    await show(<Open id={p.id} />);
    await until(() => screen.proposal);
    const other = await saveMap({ proposalId: p.id, expectedRevision: revisionOf(p), map: receiving() });
    await until(() => mapsOf(screen.proposal!).length === 1);
    await act(async () => screen.update((x) => void (x.internalNotes = "Typed here.")));
    await until(async () => (await stored(p.id)).internalNotes === "Typed here.");
    expect((await stored(p.id)).placementMaps).toEqual(other.placementMaps);
  });

  it("keeps a map that arrives while an edit is still on its way to storage", async () => {
    const p = await quote();
    await show(<Open id={p.id} />);
    await until(() => screen.proposal);
    await act(async () => screen.update((x) => void (x.internalNotes = "Typed first.")));
    await act(async () => void (await saveMap({ proposalId: p.id, expectedRevision: revisionOf(p), map: receiving() })));
    await until(async () => (await stored(p.id)).internalNotes === "Typed first.");
    expect(mapsOf(await stored(p.id)).map((m) => m.area)).toEqual(["Receiving suite"]);
    expect(mapsOf(screen.proposal!)).toHaveLength(1);
  });
});
