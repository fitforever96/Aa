"use client";

import { useState } from "react";
import { FileDown, MapPinned } from "lucide-react";
import { useToast } from "@/components/shell/Toast";
import { Badge, Card, Spinner } from "@/components/ui";
import { safeFileName, shareOrDownload } from "@/lib/client";
import type { PlacementMap } from "@/lib/maps/types";
import type { Proposal } from "@/lib/types";

/** The technician's map as a file of its own, made from the maps of what was sold. It is never part of what the customer gets. */
export function TechnicianMap({ p, maps, desk }: { p: Proposal; maps: PlacementMap[]; desk?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!maps.length) return null;
  const points = maps.reduce((n, m) => n + m.pins.length, 0);
  const name = p.customer.name || p.property.name || p.title;
  const make = async () => {
    setBusy(true);
    try {
      const { fieldPdf } = await import("@/lib/maps/pdf");
      const blob = await fieldPdf({ ...p, placementMaps: maps });
      const r = await shareOrDownload(blob, `${safeFileName(`INTERNAL ${name} technician map v${p.sold?.version ?? p.quote?.version ?? 1}`)}.pdf`, `Technician’s map, ${name}`);
      if (r === "downloaded") toast("The technician’s map was downloaded.", "ok");
    } catch (e) {
      toast(e instanceof Error ? `The map couldn’t be made: ${e.message}` : "The map couldn’t be made. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  const inside = (
    <>
      <div className="flex items-start gap-3">
        <MapPinned size={19} className="mt-0.5 shrink-0 text-red" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className={desk ? "psx-small" : "flex items-center gap-2 text-[14.5px] font-semibold"}>
            Technician’s map {!desk && <Badge>Internal</Badge>}
          </h2>
          <p className={desk ? "psx-sub !mt-1" : "mt-0.5 text-[12.5px] leading-snug text-ink3"}>
            {maps.length === 1 ? "1 map" : `${maps.length} maps`} with {points.toLocaleString("en-US")} {points === 1 ? "point" : "points"}, each with its position, group and note.
            {p.sold ? ` From version ${p.sold.version}, as it was sold.` : ""} The customer never gets this file.
          </p>
        </div>
      </div>
      <button type="button" className="btn-secondary mt-3.5 w-full" disabled={busy} onClick={() => void make()}>
        {busy ? <Spinner size={16} /> : <FileDown size={16} />} Get the technician’s map
      </button>
    </>
  );
  return desk ? (
    <section className="psx-box psx-pad" aria-label="Technician’s map">
      {inside}
    </section>
  ) : (
    <Card>{inside}</Card>
  );
}
