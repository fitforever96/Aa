"use client";

import { useState } from "react";
import clsx from "clsx";
import { AlertTriangle, Check, ChevronDown } from "lucide-react";
import { onDesktop } from "@/lib/desktop/scope";
import type { ChatTurn } from "@/lib/types";

/** What every proposal should say, and what is still missing in this one. */
export function CoreStrip({ core }: { core: NonNullable<ChatTurn["core"]> }) {
  const [open, setOpen] = useState(false);
  const ok = core.filter((c) => c.ok).length;
  const all = ok === core.length;
  return (
    <div className="mt-3 border-t hairline pt-2.5">
      <button className="flex w-full items-center gap-2.5" onClick={() => setOpen(!open)} aria-expanded={open}>
        {onDesktop() ? (
          // A count here would look like a second verdict on the PDF, so it says what is missing instead.
          <span className="min-w-0 flex-1 text-left text-[12.5px] leading-snug text-ink2">{all ? "Everything a proposal needs is in it" : `Not in it yet: ${core.flatMap((c) => (c.ok ? [] : [c.item.toLowerCase()])).join(", ")}`}</span>
        ) : (
          <>
            <span className="hud-mono text-[10px] font-semibold uppercase text-ink3">Checklist</span>
            <span className="flex flex-1 gap-[3px]">
              {core.map((c, i) => (
                <span key={c.item} className={clsx("core-seg h-[5px] flex-1 rounded-[1px]", c.ok ? "bg-ok/80" : "bg-warn")} style={{ animationDelay: `${i * 40}ms` }} />
              ))}
            </span>
            <span className={clsx("num hud-mono text-[11px] font-semibold", all ? "text-ok" : "text-warn")}>
              {ok} of {core.length}
            </span>
          </>
        )}
        <ChevronDown size={14} className={clsx("text-ink3 transition-transform duration-300", open && "rotate-180")} />
      </button>
      <div className={clsx("collapse-grid", open && "collapse-open")}>
        <div className="overflow-hidden">
          <ul className="grid gap-1 pt-2.5 sm:grid-cols-2">
            {core.map((c) => (
              <li key={c.item} className="flex gap-2 text-[12.5px] leading-snug">
                {c.ok ? <Check size={14} className="mt-px shrink-0 text-ok" /> : <AlertTriangle size={14} className="mt-px shrink-0 text-warn" />}
                <span>
                  <span className={c.ok ? "text-ink2" : "text-ink"}>{c.item}</span>
                  {c.note && <span className="block text-ink3">{c.note}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
