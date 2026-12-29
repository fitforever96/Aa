"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Sheet, Spinner } from "@/components/ui";
import { compareQuotes, compareWording, type Change } from "@/lib/composer/changes";
import { db } from "@/lib/db";
import { wordDiff } from "@/lib/wordDiff";
import type { ChatTurn, Proposal } from "@/lib/types";

const GROUP: Record<Change["group"], string> = { site: "Customer and site", scope: "Scope", schedule: "Schedule", price: "Price", terms: "Terms", format: "Document" };

/** Before and after, side by side: the deal field by field, then the wording. */
export function Comparison({ before, after }: { before: Proposal; after: Proposal }) {
  const deal = useMemo(() => compareQuotes(before, after), [before, after]);
  const wording = useMemo(() => compareWording(before, after), [before, after]);
  if (!deal.length && !wording.length) return <p className="py-4 text-[14px] text-ink2">Nothing the customer sees is different.</p>;
  return (
    <div className="space-y-5">
      <div>
        <div className="hud-section mb-2">The deal</div>
        {deal.length ? (
          <ul className="card divide-hair overflow-hidden">
            {deal.map((c) => (
              <li key={`${c.group}:${c.label}`} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13.5px] font-semibold">{c.label}</span>
                  <span className="hud-mono shrink-0 text-[10px] uppercase text-ink3">{GROUP[c.group]}</span>
                </div>
                <div className="mt-1.5 grid gap-1.5 text-[13.5px] leading-snug sm:grid-cols-2 sm:gap-3">
                  <div>
                    <span className="hud-mono block text-[10px] uppercase text-ink3">Before</span>
                    <span className="text-ink2">{c.before || "None"}</span>
                  </div>
                  <div>
                    <span className="hud-mono block text-[10px] uppercase text-ok">After</span>
                    <span className="text-ink">{c.after || "None"}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13.5px] text-ink2">Scope, schedule, prices and terms are the same.</p>
        )}
      </div>
      {wording.length > 0 && (
        <div>
          <div className="hud-section mb-2">Wording</div>
          <ul className="space-y-2.5">
            {wording.map((c) => (
              <li key={c.id} className="card px-4 py-3">
                <div className="text-[13.5px] font-semibold">
                  {c.title} {!c.before ? <span className="text-ok">· new</span> : !c.after ? <span className="text-warn">· taken out</span> : null}
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink2">
                  {wordDiff(c.before, c.after).map((d, i) =>
                    d.kind === "same" ? (
                      <span key={i}>{d.text}</span>
                    ) : d.kind === "added" ? (
                      <ins key={i} className="bg-ok/15 text-ink no-underline">
                        {d.text}
                      </ins>
                    ) : (
                      <del key={i} className="text-ink3 decoration-red/70">
                        {d.text}
                      </del>
                    ),
                  )}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** What one request changed: the version saved just before it against the version right after it. */
export function CompareSheet({ proposal, turn, onClose }: { proposal: Proposal; turn: ChatTurn | null; onClose: () => void }) {
  const pair = useLiveQuery(async () => {
    if (!turn?.beforeVersionId) return null;
    const before = (await db().versions.get(turn.beforeVersionId))?.snapshot;
    const chat = proposal.chat ?? [];
    const next = chat.slice(chat.findIndex((t) => t.id === turn.id) + 1).find((t) => t.beforeVersionId);
    const after = next ? (await db().versions.get(next.beforeVersionId!))?.snapshot : proposal;
    return before && after ? { before, after } : null;
  }, [turn?.id, proposal]);
  return (
    <Sheet open={!!turn} onClose={onClose} title="Compare changes" wide>
      {pair ? <Comparison {...pair} /> : pair === undefined ? <Spinner /> : <p className="py-4 text-[14px] text-ink2">The earlier version is no longer on this device.</p>}
    </Sheet>
  );
}
