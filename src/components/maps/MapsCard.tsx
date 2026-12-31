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
import { leaveOut, mapsOf, removeMap, revisionOf, saveMap, whyClosed } from "@/lib/maps/store";
import type { PlacementMap } from "@/lib/maps/types";
import type { ID, Proposal } from "@/lib/types";
import { MapEditor, type SavedMap } from "./MapEditor";
import { MapPicture } from "./MapPicture";
import { useOpenMap } from "./useOpenMap";

export const pointsOf = (m: PlacementMap) => `${m.pins.length} ${m.pins.length === 1 ? "point" : "points"}`;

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
  const [removed, setRemoved] = useState<PlacementMap | null>(null);
  const [fresh, setFresh] = useState<ID | null>(null);
  const maps = mapsOf(p);
  const closed = whyClosed(p);

  const show = (mapId: ID) => {
    setFresh(mapId);
    root.current?.scrollIntoView({ block: "nearest" });
  };
  // The map may have been drawn on another page.
  const mine = arriving?.proposal.id === p.id;
  useEffect(() => {
    if (!mine || !arriving) return;
    show(arriving.mapId);
    arriving = null;
  }, [mine]);

  if (!mapsOn()) return null;

  /** What is on screen is stored first. The change then starts from exactly that. */
  const change = async (run: (at: { proposalId: ID; expectedRevision: string }) => Promise<Proposal>) => {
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
  const remove = async (m: PlacementMap) => {
    if (await change((at) => removeMap({ ...at, mapId: m.id }))) setRemoved(m);
  };
  const undo = async (m: PlacementMap) => {
    const back = await change(async (at) => {
      const next = await saveMap({ ...at, map: m });
      return m.leftOut ? leaveOut({ proposalId: p.id, expectedRevision: revisionOf(next), mapId: m.id, out: true }) : next;
    });
    if (back) setRemoved(null);
  };

  const add = !closed && (
    <button className="btn-secondary btn-sm" onClick={() => editor.show(null)}>
      <Plus size={14} /> {maps.length ? "Add another map" : "Create map"}
    </button>
  );
  const rows = maps.map((m) => (
    <div key={m.id} data-map={m.id} className={clsx("flex items-start gap-3.5 p-3.5", fresh === m.id && "bg-ok/[0.06]")}>
      <MapPicture map={m} className={clsx("w-[112px] sm:w-[132px]", m.leftOut && "opacity-50")} />
      <div className="min-w-0 flex-1">
        <div className="break-words text-[14.5px] font-semibold leading-snug">{m.area || m.title}</div>
        <div className="mt-0.5 text-[12.5px] leading-snug text-ink3">
          {pointsOf(m)}
          {!m.verified && " · still a draft"}
          {m.leftOut && " · not in the customer PDF"}
        </div>
        {!closed && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button className="btn-secondary btn-sm" onClick={() => editor.show(m.id)}>
              <Pencil size={13} /> Edit map
            </button>
            <button className="btn-ghost btn-sm" disabled={busy} onClick={() => void change((at) => leaveOut({ ...at, mapId: m.id, out: !m.leftOut }))}>
              {m.leftOut ? "Put in the PDF" : "Leave out of the PDF"}
            </button>
            <button className="btn-ghost btn-sm" disabled={busy} onClick={() => void remove(m)} aria-label={`Remove the map ${m.area || m.title}`}>
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>
    </div>
  ));

  return (
    <div ref={root} data-testid="maps">
      {desk ? (
        <div className="psx-spread mb-3">
          <div className="psx-kicker">Placement maps</div>
          {add}
        </div>
      ) : (
        <SectionTitle action={add}>Placement maps</SectionTitle>
      )}
      <Card pad={false} className="divide-hair overflow-hidden">
        {rows}
        {!maps.length && !removed && (
          <p className="flex items-start gap-3 p-4 text-[13px] leading-snug text-ink3">
            <MapPinned size={18} className="mt-px shrink-0" aria-hidden />
            Draw the site and mark where each device stands. The map becomes extra pages at the end of the customer PDF. It never changes the quote.
          </p>
        )}
        {removed && (
          <div role="status" className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
            <span className="min-w-0 flex-1 break-words text-ink2">The map “{removed.area || removed.title}” was removed.</span>
            <button className="btn-secondary btn-sm shrink-0" disabled={busy} onClick={() => void undo(removed)}>
              <RotateCcw size={13} /> Undo
            </button>
          </div>
        )}
        {closed && <p className="p-4 text-[13px] leading-snug text-ink2">{closed}</p>}
      </Card>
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
