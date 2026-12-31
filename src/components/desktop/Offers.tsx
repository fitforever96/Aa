"use client";

import { useState } from "react";
import { reachesOf, lostCoverage } from "@/lib/desktop/coverage";
import { margin } from "@/lib/desktop/margin";
import type { Difference } from "@/lib/engine/profit";
import { describe } from "@/lib/negotiation/moves";
import type { Comparison, Path, PathId } from "@/lib/negotiation/options";
import { usd } from "@/lib/profit/format";
import type { Proposal } from "@/lib/types";
import { FactFold } from "./Fold";
import { ScenarioTable, type Column } from "./ScenarioTable";
import { eachService } from "@/lib/desktop/scope";

const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());
const pathOf = (c: Comparison, id: PathId): Path | null => (id === "keep" ? c.keep : id === "accept" ? c.accept : c.counter);

/** What they asked for, in a few words: "10% off", "All 80 stations each service". */
function askedFor(p: Proposal, c: Comparison): string {
  const { moves } = c.accept;
  if (moves.length !== 1) return "Their request";
  const [m] = moves;
  if (m.kind === "discount") return m.pct ? `${Number(m.pct.toFixed(2))}% discount` : `${usd(m.cents ?? 0)} off`;
  if (m.kind === "coverage") {
    const r = reachesOf(c.accept.proposal).find((x) => x.programId === m.programId && x.key === m.device);
    return r ? `${m.perVisit == null ? "All " : ""}${r.each.toLocaleString("en-US")} at each service` : "Their request";
  }
  if (m.kind === "frequency") return `${describe(p, m).to} service`;
  return "Their request";
}

/** The original quote, what the customer asked for and the counteroffer, next to each other. */
export function Offers({ p, c, chosen, onChoose }: { p: Proposal; c: Comparison; chosen: PathId; onChoose: (id: PathId) => void }) {
  const [more, setMore] = useState(false);
  const column = (id: PathId, title: string, hint: string): Column => {
    const x = pathOf(c, id);
    if (!x) return { id, title, hint: /nothing to counter/.test(c.counterReason ?? "") ? "Not needed" : "Not possible this way", price: "", sums: c.keep.profit.sums.combined, change: null, reach: [], none: c.counterReason };
    const changed = x.prices.filter((y) => y.changed),
      shown = x.prices.length > 2 && changed.length ? changed : x.prices;
    return { id, title, hint, price: shown.map((y) => [y.label, y.text].filter(Boolean).join(" ")).join(", "), sums: x.profit.sums.combined, change: id === "keep" ? null : (x.change as Difference), reach: reachesOf(x.proposal), lost: id === "keep" ? null : lostCoverage(p, x.proposal) };
  };
  const m = c.counter?.mode;
  const columns = [column("keep", "Original quote", "As it stands today"), column("accept", askedFor(p, c), "What the customer asked for"), column("counter", "Counteroffer", m === "work" ? "Less work at their price" : m === "price" ? (c.wide ? "Your own discount" : "Your own price") : `Holds ${margin(c.target)}`)];
  const x = pathOf(c, chosen);
  return (
    <>
      <ScenarioTable change label="Original quote, request and counteroffer" columns={columns} chosen={chosen} onChoose={(id) => onChoose(id as PathId)} />
      {x && (
        <div className="border-t hairline pt-4">
          <p className="max-w-[860px] text-[14px] leading-relaxed" data-testid="why">
            {eachService(x.why)}
          </p>
          {x.own && (
            <p className="mt-1.5 text-[12.5px] leading-snug text-ink2">
              Over its own {lower(x.own.period)}: {usd(x.own.sums.combined.revenue)} revenue{x.own.sums.combined.profit != null && `, ${usd(x.own.sums.combined.profit)} profit`}.
            </p>
          )}
          {x.assumptions.length > 0 && (
            <div className="psx-facts">
              <FactFold label="Assumptions behind this" value="" open={more} onToggle={() => setMore(!more)}>
                <ul className="grid gap-1.5 pb-3 text-[13px] leading-snug text-ink2">
                  {x.assumptions.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </FactFold>
            </div>
          )}
        </div>
      )}
    </>
  );
}
