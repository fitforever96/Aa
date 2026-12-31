"use client";

import { useState } from "react";
import clsx from "clsx";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { affected } from "@/lib/negotiation/affects";
import { describe, type Reading } from "@/lib/negotiation/moves";
import type { Comparison } from "@/lib/negotiation/options";
import type { Proposal } from "@/lib/types";
import { useAI } from "@/lib/client";
import { eachService } from "@/lib/desktop/scope";

const low = (s: string) => s.toLowerCase();
const and = (a: string[]) => (a.length < 2 ? (a[0] ?? "") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

/** The request, tied to the customer's own sentence and the term it would change. Shown before any option. */
export function WhatChanged({ p, r, by, asked, fromCustomer, c, onEdit, onRemove }: { p: Proposal; r: Reading; by: string; asked: string; fromCustomer: boolean; c: Comparison | null; onEdit: () => void; onRemove: (id: string) => void }) {
  const AI = useAI().name;
  const [open, setOpen] = useState(false);
  const areas = c ? affected(p, c.accept.proposal) : [];
  const hit = areas.filter((a) => a.changed);
  const same = areas.filter((a) => !a.changed);
  const cited = new Set(r.moves.map((m) => m.words));
  return (
    <Card>
      <SectionTitle
        action={
          <button className="btn-ghost btn-sm -my-1" onClick={onEdit}>
            Edit request
          </button>
        }
      >
        What changed?
      </SectionTitle>
      {asked && !(cited.size === 1 && cited.has(asked)) && <p className="mb-3 line-clamp-4 whitespace-pre-wrap text-[13.5px] leading-snug text-ink2">“{asked}”</p>}
      {!r.moves.length && <p className="text-[14px] leading-snug">Nothing in this {fromCustomer ? "message" : "request"} changes the scope, the schedule, the term or the price.</p>}
      <ul className="space-y-4">
        {r.moves.map((m) => {
          const t = describe(p, m);
          const name = p.programs.length > 1 ? p.programs.find((x) => x.id === m.programId)?.name : "";
          return (
            <li key={m.id} className="msg-in">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] text-ink3">
                    {name ? `${name} · ` : ""}
                    {eachService(t.label)}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[16px] font-semibold leading-snug">
                    {t.from && (
                      <>
                        <span className="text-ink2">{t.from}</span>
                        <ArrowRight size={15} className="shrink-0 text-red" aria-label="to" />
                      </>
                    )}
                    <span>{t.to}</span>
                  </div>
                </div>
                {r.moves.length > 1 && (
                  <button className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink3 hover:bg-surface2 hover:text-ink" onClick={() => onRemove(m.id)} aria-label={`Leave out: ${t.label}`}>
                    <X size={16} />
                  </button>
                )}
              </div>
              <dl className="mt-2 space-y-1 text-[13px] leading-snug">
                {m.words && (
                  <div>
                    <dt className="inline text-ink3">{fromCustomer ? "They wrote: " : "Your words: "}</dt>
                    <dd className="inline text-ink">“{m.words}”</dd>
                  </div>
                )}
                {t.current && (
                  <div>
                    <dt className="inline text-ink3">The quote says: </dt>
                    <dd className="inline text-ink2">{t.current}</dd>
                  </div>
                )}
              </dl>
            </li>
          );
        })}
      </ul>
      {r.notes.length > 0 && (
        <ul className="mt-3 space-y-1 border-t hairline pt-3 text-[13px] leading-snug text-ink2">
          {r.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {hit.length > 0 && (
        <div className="mt-3.5 border-t hairline pt-2">
          <button className="flex min-h-[44px] w-full items-center gap-2 text-left text-[13px] leading-snug" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="min-w-0 flex-1 text-ink2">
              <span className="font-semibold text-ink">Affects {low(and(hit.map((a) => a.label)))}.</span> {same.length > 0 && `Doesn’t touch ${low(and(same.map((a) => a.label)))}.`}
            </span>
            <ChevronDown size={16} className={clsx("shrink-0 text-ink3 transition-transform", open && "rotate-180")} />
          </button>
          <Collapse open={open}>
            <dl className="divide-hair pb-1 text-[13px] leading-snug">
              {areas.map((a) => (
                <div key={a.key} className="grid gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[104px_1fr]">
                  <dt className={a.changed ? "font-semibold text-ink" : "text-ink3"}>{a.label}</dt>
                  <dd className="min-w-0">
                    {a.changed ? (
                      <>
                        <span className="block text-ink3">Now: {a.now || "None"}</span>
                        <span className="block text-ink">If you agree: {a.then || "None"}</span>
                      </>
                    ) : (
                      <span className="text-ink2">{a.now}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </Collapse>
        </div>
      )}
      <p className="mt-2 text-[12px] leading-snug text-ink3">
        {by === "this device" ? `Read on this device, without ${AI}. ` : by ? `Read by ${by}. ` : ""}A request isn’t an agreement. The quote changes only if you apply an option.
      </p>
    </Card>
  );
}
