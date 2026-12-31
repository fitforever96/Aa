"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Link2, Search, Unlink2 } from "lucide-react";
import { Badge, Sheet } from "@/components/ui";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/actions";
import { relTime } from "@/lib/client";
import { db } from "@/lib/db";
import type { ID, Proposal } from "@/lib/types";
import { mainPrice, nameOf, siteOf, workOf } from "./Frame";
import { toolHref } from "./Rail";

const same = (a: Proposal, b: Proposal) => a.id !== b.id && nameOf(a).trim().toLowerCase() === nameOf(b).trim().toLowerCase();
const started = (p: Proposal) => new Date(p.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** What tells a proposal apart from others: where it is, what is sold, for how much. */
export const aboutOf = (p: Proposal) => [siteOf(p), workOf(p), mainPrice(p)].filter(Boolean).join("  ·  ");

/** One proposal with everything needed to know it is the right one. */
export function ProposalLine({ p, twin }: { p: Proposal; /** Another one has the same name. */ twin?: boolean }) {
  return (
    <span className="flex items-start gap-3">
      <span className="min-w-0 flex-1">
        <b className="block break-words text-[14.5px] leading-snug">{nameOf(p)}</b>
        <span className="mt-0.5 block whitespace-pre-wrap text-[12.5px] leading-snug text-ink2">{aboutOf(p)}</span>
        <span className="mt-0.5 block text-[12px] text-ink3">
          {twin && `Started ${started(p)}, `}
          {twin ? "changed" : "Changed"} {relTime(p.updatedAt)}
        </span>
      </span>
      <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
    </span>
  );
}

/** Choose one proposal by hand. Nothing is ever chosen for the rep. */
export function ProposalPicker({ open, title, note, current, onPick, onClose }: { open: boolean; title: string; note: string; current?: ID | null; onPick: (p: Proposal) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const all = useLiveQuery(async () => (open ? (await db().proposals.orderBy("updatedAt").reverse().toArray()).filter((p) => p.status !== "archived") : undefined), [open]);
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (all ?? []).filter((p) => words.every((w) => `${nameOf(p)} ${p.title} ${aboutOf(p)} ${STATUS_LABEL[p.status]}`.toLowerCase().includes(w)));
  }, [all, q]);
  const close = () => {
    setQ("");
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={title}>
      <p className="mb-3 text-[13px] leading-snug text-ink2">{note}</p>
      {(all?.length ?? 0) > 4 && (
        <label className="relative mb-3 block">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" aria-hidden />
          <input className="input !pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, place or service" aria-label="Search proposals" />
        </label>
      )}
      <ul className="card divide-hair mb-1 max-h-[52vh] overflow-y-auto">
        {found.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-current={p.id === current ? "true" : undefined}
              className="w-full px-4 py-3 text-left hover:bg-surface2/60 aria-[current]:bg-surface2"
              onClick={() => {
                onPick(p);
                close();
              }}
            >
              <ProposalLine p={p} twin={(all ?? []).some((x) => same(x, p))} />
            </button>
          </li>
        ))}
        {all && !found.length && <li className="px-4 py-5 text-[13.5px] text-ink2">{all.length ? "No proposal has all of these words." : "There is no proposal on this device yet."}</li>}
      </ul>
    </Sheet>
  );
}

/** Which proposal the research is linked to, or that it stands on its own. */
export function LinkBar({ site, lost, busy, onLink, onUnlink }: { site: Proposal | null; /** The proposal it was linked to is gone. */ lost: boolean; busy: boolean; onLink: () => void; onUnlink: () => void }) {
  const twin = useLiveQuery(async () => (site ? (await db().proposals.toArray()).some((x) => x.status !== "archived" && same(x, site)) : false), [site]);
  return (
    <span className="psx-linkbar flex flex-wrap items-center gap-x-4 gap-y-2 text-[13.5px]">
      {site ? (
        <>
          <span className="inline-flex min-w-0 items-center gap-2">
            <Link2 size={15} className="shrink-0 text-red" aria-hidden />
            <span className="min-w-0 break-words">
              <span className="text-ink2">Linked to </span>
              <b className="text-ink">{nameOf(site)}</b>
              {twin && <span className="text-ink2"> ({[workOf(site), mainPrice(site), `started ${started(site)}`].filter(Boolean).join(", ")})</span>}
            </span>
          </span>
          <Link href={toolHref(site.id, "review")} className="psx-link inline-flex items-center gap-1.5 font-medium">
            <ArrowLeft size={15} aria-hidden /> Back to proposal
          </Link>
          {!busy && (
            <>
              <button type="button" className="psx-link font-medium" onClick={onLink}>
                Change
              </button>
              <button type="button" className="psx-link inline-flex items-center gap-1.5 font-medium" onClick={onUnlink}>
                <Unlink2 size={15} aria-hidden /> Unlink
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <span className="text-ink2" role={lost ? "status" : undefined}>
            {lost ? "The proposal this was linked to is no longer on this device. It isn’t linked to any other." : "Independent research. It isn’t linked to a proposal."}
          </span>
          {!busy && (
            <button type="button" className="psx-link inline-flex items-center gap-1.5 font-medium" onClick={onLink}>
              <Link2 size={15} aria-hidden /> Link proposal
            </button>
          )}
        </>
      )}
    </span>
  );
}
