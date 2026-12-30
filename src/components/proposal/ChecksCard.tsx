"use client";

import { useState } from "react";
import clsx from "clsx";
import { AlertTriangle, Check, ChevronDown, CircleDashed, X } from "lucide-react";
import { Card } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { FactFold } from "@/components/desktop/Fold";
import { qcSummary, stepFor, type QCCheck, type QCGroup } from "@/lib/qc";

const GROUP_LABEL: Record<QCGroup, string> = { financial: "Prices", operational: "Scope and schedule", legal: "Promises and claims", document: "Document", visual: "Finished pages" };
const GROUPS: QCGroup[] = ["financial", "operational", "legal", "document", "visual"];
/** Where a point is put right, in the words of the step names. */
const PLACE: Record<number, string> = { 0: "Open Customer", 1: "Open Services", 2: "Open Conditions", 3: "Open Equipment", 5: "Open Pricing", 6: "Open Document" };

function Mark({ s }: { s: QCCheck["status"] }) {
  if (s === "pass") return <Check size={15} className="mt-0.5 shrink-0 text-ok" aria-label="Passed" />;
  if (s === "warn") return <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" aria-label="Look at this" />;
  if (s === "fail") return <X size={15} className="mt-0.5 shrink-0 text-red" aria-label="Failed" />;
  return <CircleDashed size={15} className="mt-0.5 shrink-0 text-ink3" aria-label="Not checked yet" />;
}

/**
 * The quality checks in one line. What failed shows by itself with the way to put it right;
 * everything else is one tap away.
 */
export function ChecksCard({ checks, onGo, line: asLine }: { checks: QCCheck[]; onGo: (step: number) => void; /** One line of the desktop's quality review instead of a card of its own. */ line?: boolean }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const sum = qcSummary(checks);
  const failed = checks.filter((c) => c.status === "fail");
  const look = checks.filter((c) => c.status === "warn");
  const rest = checks.filter((c) => c.status === "pass" || c.status === "not_run");
  const words = [sum.fail && `${sum.fail} to fix`, sum.warn && `${sum.warn} to look at`, `${sum.pass} passed`].filter(Boolean).join(" · ");
  const line = (c: QCCheck) => (
    <li key={c.id} className="flex gap-2.5 px-4 py-2.5">
      <Mark s={c.status} />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-medium leading-snug">{c.label}</div>
        <div className="text-[12.5px] leading-snug text-ink3">{c.detail}</div>
        {(c.status === "fail" || c.status === "warn") && (
          <button className="-ml-1 mt-0.5 min-h-[36px] px-1 text-[13px] font-semibold text-red" onClick={() => onGo(stepFor(c))}>
            {PLACE[stepFor(c)]}
          </button>
        )}
      </div>
    </li>
  );
  const first = failed.length > 0 && <ul className="divide-hair border-t hairline">{failed.map(line)}</ul>;
  const more = (
    <>
      {look.length > 0 && <ul className="divide-hair border-t hairline">{look.map(line)}</ul>}
      {!all && (
        <button className="w-full border-t hairline px-4 py-3 text-left text-[13px] font-semibold text-red" onClick={() => setAll(true)}>
          Show the {rest.length} others
        </button>
      )}
      {all &&
        GROUPS.map((g) => {
          const items = rest.filter((c) => c.group === g);
          return (
            !!items.length && (
              <div key={g} className="border-t hairline">
                <div className="hud-eyebrow px-4 pb-1 pt-3">{GROUP_LABEL[g]}</div>
                <ul className="divide-hair">{items.map(line)}</ul>
              </div>
            )
          );
        })}
    </>
  );
  if (asLine)
    return (
      <FactFold label="Quality checks" value={`${sum.pass} / ${sum.pass + sum.warn + sum.fail}`} tone={sum.fail || sum.warn ? "warn" : undefined} note={sum.fail || sum.warn ? words : undefined} open={open} onToggle={() => setOpen(!open)} shown={first}>
        {more}
      </FactFold>
    );
  return (
    <Card pad={false} className={clsx("overflow-hidden", sum.fail > 0 && "border-red/40")}>
      <button className="flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={clsx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", sum.fail ? "bg-red/15 text-red" : sum.warn ? "bg-warn/15 text-warn" : "bg-ok/15 text-ok")}>{sum.fail ? <X size={15} /> : sum.warn ? <AlertTriangle size={14} /> : <Check size={15} />}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold">Quality check</span>
          <span className="block text-[12.5px] leading-snug text-ink3">{words}</span>
        </span>
        <ChevronDown size={17} className={clsx("chev shrink-0 text-ink3", open && "chev-open")} />
      </button>
      {first}
      <Collapse open={open}>{more}</Collapse>
    </Card>
  );
}
