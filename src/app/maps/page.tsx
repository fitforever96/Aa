"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronRight, MapPinned, Pencil, Plus } from "lucide-react";
import { MapEditor } from "@/components/maps/MapEditor";
import { MapPicture } from "@/components/maps/MapPicture";
import { pointsOf, useGoToMap } from "@/components/maps/MapsCard";
import { useOpenMap } from "@/components/maps/useOpenMap";
import { nameOf } from "@/components/desktop/Frame";
import { useToast } from "@/components/shell/Toast";
import { Badge, EmptyState, Page, PageHeader } from "@/components/ui";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/actions";
import { relTime } from "@/lib/client";
import { db } from "@/lib/db";
import { mapsOn } from "@/lib/maps/on";
import { mapsOf, whyClosed } from "@/lib/maps/store";
import type { Proposal } from "@/lib/types";

/** The step of a proposal that shows its maps next to the finished pages. */
const REVIEW = 7;
const latest = (p: Proposal) => mapsOf(p).reduce((at, m) => (m.savedAt && m.savedAt > at ? m.savedAt : at), "") || p.updatedAt;

export default function MapsPage() {
  return <Suspense>{mapsOn() ? <Maps /> : <Off />}</Suspense>;
}

/** An old link while the feature is switched off. */
function Off() {
  return (
    <>
      <PageHeader title="Placement maps" back="/" />
      <Page>
        <EmptyState title="Placement maps are switched off" body="Saved maps stay in their proposals." />
      </Page>
    </>
  );
}

function Maps() {
  const editor = useOpenMap();
  const goTo = useGoToMap();
  const toast = useToast();
  const all = useLiveQuery(() => db().proposals.toArray(), []);
  const list = useMemo(() => all?.filter((p) => p.status !== "archived" && mapsOf(p).length).sort((a, b) => latest(b).localeCompare(latest(a))), [all]);
  const add = (
    <button className="btn-primary" onClick={() => editor.show(null)}>
      <Plus size={17} /> New map
    </button>
  );
  return (
    <>
      <PageHeader title="Placement maps" eyebrow="Where the devices stand" actions={!!list?.length && add} />
      <Page>
        {list?.length === 0 && <EmptyState icon={<MapPinned size={26} />} title="No maps yet" body="Draw a site, mark where each device stands, and add the map to a proposal as extra pages for the customer." action={add} />}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {list?.map((p) => {
            const closed = whyClosed(p);
            return (
              <section key={p.id} className="card divide-hair overflow-hidden" aria-label={nameOf(p)}>
                <Link href={`/proposal?id=${p.id}&step=${REVIEW}`} className="row-press flex items-center gap-3 px-4 py-3 hover:bg-surface2/60">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{nameOf(p)}</span>
                    <span className="mt-0.5 block truncate text-[12.5px] text-ink3">
                      {relTime(latest(p))} · {p.title}
                    </span>
                  </span>
                  <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
                  <ChevronRight size={17} className="shrink-0 text-ink3" aria-hidden />
                </Link>
                {mapsOf(p).map((m) => (
                  <div key={m.id} className="flex items-center gap-3.5 p-3.5">
                    <MapPicture map={m} className="w-[112px] sm:w-[132px]" />
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-[14.5px] font-semibold leading-snug">{m.area || m.title}</div>
                      <div className="mt-0.5 text-[12.5px] leading-snug text-ink3">
                        {pointsOf(m)}
                        {!m.verified && " · still a draft"}
                        {m.leftOut && " · not in the customer PDF"}
                      </div>
                      {!closed && (
                        <button className="btn-secondary btn-sm mt-2.5" onClick={() => editor.show(m.id, p.id)}>
                          <Pencil size={13} /> Edit map
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {closed && <p className="px-4 py-3 text-[13px] leading-snug text-ink2">{closed}</p>}
              </section>
            );
          })}
        </div>
      </Page>
      {editor.open && (
        <MapEditor
          proposalId={editor.of}
          mapId={editor.mapId}
          onClose={(saved) => {
            if (!saved) return editor.hide();
            toast(`Map saved in ${nameOf(saved.proposal)}.`);
            goTo(saved, REVIEW);
          }}
        />
      )}
    </>
  );
}
