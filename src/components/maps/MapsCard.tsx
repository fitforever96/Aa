"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { MapPinned, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { Commit } from "@/components/proposal/types";
import { useToast } from "@/components/shell/Toast";
import { Card, SectionTitle } from "@/components/ui";
import { nameOf } from "@/components/desktop/Frame";
import { db } from "@/lib/db";
import { mapsOn } from "@/lib/maps/on";
import { leaveOut, mapsOf, putBack, removeMap, revisionOf, whyClosed } from "@/lib/maps/store";
import type { PlacementMap } from "@/lib/maps/types";
import type { ID, Proposal } from "@/lib/types";
import { MapEditor, type SavedMap } from "./MapEditor";
import { MapPicture } from "./MapPicture";
import { useOpenMap } from "./useOpenMap";

export const pointsOf = (m: PlacementMap) => `${m.pins.length} ${m.pins.length === 1 ? "point" : "points"}`;

/** Brings a map into view, and keeps it there while the pages above it are still being made. The first touch ends that. */
function bringIntoView(row: Element | null | undefined) {
  if (!row) return;
  const look = () => row.scrollIntoView({ block: "nearest" });
  look();
  if (typeof ResizeObserver === "undefined") return;
  const watch = new ResizeObserver(look);
  watch.observe(document.body);
  const stop = () => {
    watch.disconnect();
    for (const e of ["wheel", "touchstart", "pointerdown", "keydown"]) window.removeEventListener(e, stop);
  };
  for (const e of ["wheel", "touchstart", "pointerdown", "keydown"]) window.addEventListener(e, stop, { passive: true });
  setTimeout(stop, 6000);
}

/** The map that was saved last, until the card of its proposal has brought it into view. */
let arriving: SavedMap | null = null;
/** Goes to the proposal a map was saved in, where its card shows the map. */
export function useGoToMap() {
  const router = useRouter();
  return (saved: SavedMap, step: number) => {
    arriving = saved;
    router.replace(`/proposal?id=${saved.proposal.id}&step=${step}`);
  };
}

/**
 * The placement maps of a proposal: what they show, whether the customer gets them, and the way into
 * the editor. The same card stands in the Equipment and the Review step. A drawing never changes the quote.
 */
export function MapsCard({ p, commit, step, desk }: { p: Proposal; commit: Commit; /** The step this card stands in, so another proposal opens at the same place. */ step: number; desk?: boolean }) {
  const goTo = useGoToMap();
  const toast = useToast();
  const editor = useOpenMap();
  const root = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState<{ map: PlacementMap; at: number } | null>(null);
  const [fresh, setFresh] = useState<ID | null>(null);
  const maps = mapsOf(p);
  const closed = whyClosed(p);

  const show = (mapId: ID) => {
    setFresh(mapId);
    bringIntoView([...(root.current?.querySelectorAll<HTMLElement>("[data-map]") ?? [])].find((x) => x.dataset.map === mapId));
  };
  // The map may have been drawn on another page.
  const mine = arriving?.proposal.id === p.id;
  useEffect(() => {
    if (!mine || !arriving) return;
    show(arriving.mapId);
    arriving = null;
  }, [mine]);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), 5000);
    return () => clearTimeout(t);
  }, [fresh]);

  if (!mapsOn()) return null;

  /** What is on screen is stored first. The change then starts from exactly that. */
  const change = async (run: (x: { proposalId: ID; expectedRevision: string }) => Promise<Proposal>) => {
    setBusy(true);
    try {
      return await commit(async () => {
        const stored = await db().proposals.get(p.id);
        if (!stored) throw new Error("This proposal is no longer on this device.");
        return run({ proposalId: p.id, expectedRevision: revisionOf(stored) });
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn’t work. Try again.", "error");
      return null;
    } finally {
      setBusy(false);
    }
  };
  const remove = async (map: PlacementMap, at: number) => {
    if (await change((x) => removeMap({ ...x, mapId: map.id }))) setRemoved({ map, at });
  };
  const undo = async (was: { map: PlacementMap; at: number }) => {
    if (await change((x) => putBack({ ...x, ...was }))) setRemoved(null);
  };

  const add = !closed && (
    <button className="btn-secondary btn-sm" onClick={() => editor.show(null)}>
      <Plus size={14} /> {maps.length ? "Add another map" : "Create map"}
    </button>
  );
  const inset = desk ? "-mx-3 rounded-xl px-3 py-4" : "p-3.5";
  const list = (
    <>
      {maps.map((m, i) => (
        // The buttons stand next to the picture where there is room, and below it on a phone and in the narrow column of the review.
        <div key={m.id} data-map={m.id} className={clsx("grid scroll-my-36 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 gap-y-2.5 transition-colors duration-700", inset, fresh === m.id && "bg-ok/[0.06]")}>
          <MapPicture map={m} className={clsx("w-[112px] sm:w-[132px]", !desk && "sm:row-span-2", m.leftOut && "opacity-50")} />
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="break-words text-[14.5px] font-semibold leading-snug">{m.area || m.title}</div>
              <div className="mt-0.5 text-[12.5px] leading-snug text-ink3">
                {pointsOf(m)}
                {!m.verified && " · still a draft"}
                {m.leftOut && " · not in the customer PDF"}
              </div>
            </div>
            {!closed && (
              <button className="btn-ghost btn-sm -mr-1 -mt-1 shrink-0" disabled={busy} onClick={() => void remove(m, i)} aria-label={`Remove the map ${m.area || m.title}`}>
                <Trash2 size={15} />
              </button>
            )}
          </div>
          {!closed && (
            <div className={clsx("col-span-2 flex items-center gap-2", !desk && "sm:col-span-1")}>
              <button className="btn-secondary btn-sm" onClick={() => editor.show(m.id)}>
                <Pencil size={13} /> Edit map
              </button>
              <button className="btn-ghost btn-sm" disabled={busy} onClick={() => void change((x) => leaveOut({ ...x, mapId: m.id, out: !m.leftOut }))}>
                {m.leftOut ? "Put in the PDF" : "Leave out of the PDF"}
              </button>
            </div>
          )}
        </div>
      ))}
      {!maps.length && !removed && !closed && (
        <p className={clsx("flex items-start gap-3 text-[13px] leading-snug text-ink3", inset)}>
          <MapPinned size={18} className="mt-px shrink-0" aria-hidden />
          Draw the site and mark where each device stands. The map becomes extra pages at the end of the customer PDF. It never changes the quote.
        </p>
      )}
      {removed && (
        <div role="status" className={clsx("flex items-center gap-3 text-[13px]", inset)}>
          <span className="min-w-0 flex-1 break-words text-ink2">The map “{removed.map.area || removed.map.title}” was removed.</span>
          <button className="btn-secondary btn-sm shrink-0" disabled={busy} onClick={() => void undo(removed)}>
            <RotateCcw size={13} /> Undo
          </button>
        </div>
      )}
      {closed && <p className={clsx("text-[13px] leading-snug text-ink2", inset)}>{closed}</p>}
    </>
  );

  return (
    <div ref={root} data-testid="maps">
      {desk ? (
        <section className="psx-box px-[var(--psx-pad)] pb-1 pt-[var(--psx-pad)]" aria-label="Placement maps">
          <div className="psx-spread mb-2">
            <div className="psx-kicker">Placement maps</div>
            {add}
          </div>
          <div className="divide-hair">{list}</div>
        </section>
      ) : (
        <>
          <SectionTitle action={add}>Placement maps</SectionTitle>
          <Card pad={false} className="divide-hair overflow-hidden">
            {list}
          </Card>
        </>
      )}
      {editor.open && (
        <MapEditor
          proposalId={p.id}
          mapId={editor.mapId}
          before={() => commit(async () => (await db().proposals.get(p.id)) ?? p)}
          onStored={(saved) => (saved.id === p.id ? void commit(async () => saved) : undefined)}
          onClose={(saved) => {
            if (saved) toast(`Map saved in ${nameOf(saved.proposal)}.`);
            if (saved && saved.proposal.id !== p.id) return goTo(saved, step);
            editor.hide();
            if (saved) show(saved.mapId);
          }}
        />
      )}
    </div>
  );
}
