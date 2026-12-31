"use client";

import { useRef, useState, type ReactNode } from "react";
import { Columns3, FileCheck2, Handshake, LockKeyhole, Target } from "lucide-react";
import { devicesText, type Group, type Profit, type Sums, type View } from "@/lib/engine/profit";
import { pct, usd } from "@/lib/profit/format";
import { deviceShort } from "@/lib/quote/devices";
import type { Proposal } from "@/lib/types";
import { FactFold } from "./Fold";
import { Fact } from "./Figures";
import { Head, nameOf } from "./Frame";
import { MarginFirst } from "./MarginFirst";

const YEAR = (period: string) => /^12 months$/.test(period);

/** What the work is, in a line: the devices of one route, or the services when there are several. */
function workOf(profit: Profit): [string, string] {
  const [job] = profit.jobs;
  if (!job) return ["No service yet", ""];
  if (profit.jobs.length > 1) return [`${profit.jobs.length} services`, profit.jobs.map((j) => `${j.name}, ${j.cadence.replace(/^./, (c) => c.toLowerCase())}`).join(" · ")];
  const [d] = job.devices;
  if (!d || job.devices.length > 1) return [job.name, job.cadence];
  const short = deviceShort(d.tag);
  if (!job.recurring) return [devicesText(d.total, d.tag), job.cadence];
  return [`${devicesText(d.perVisit, d.tag)} at each service`, `${job.cadence}, ${d.perVisit < d.total ? `rotating all ${d.total.toLocaleString("en-US")} ${short}` : `all ${d.total.toLocaleString("en-US")} ${short} at every service`}`];
}

/** Profitability: what the job leaves first, the comparison right below it, and then the worksheet it comes from. */
export function DeskProfit({
  p,
  profit,
  sums: f,
  shown,
  views,
  failed,
  question,
  assumed,
  revenue,
  costs,
  usual,
  scenarios,
  target,
  review,
  apart,
  onNegotiate,
  onReview,
}: {
  p: Proposal;
  profit: Profit;
  sums: Sums;
  shown: View;
  views: ReactNode;
  failed: ReactNode;
  question: ReactNode;
  assumed: ReactNode;
  revenue: ReactNode;
  costs: { key: Group; lines: ReactNode }[];
  usual: ReactNode;
  scenarios: ReactNode;
  /** The part of the comparison that finds a price. */
  target: React.RefObject<HTMLDivElement | null>;
  review: ReactNode;
  apart: ReactNode;
  onNegotiate?: () => void;
  onReview: () => void;
}) {
  const [work, cadence] = workOf(profit);
  const [more, setMore] = useState(false);
  const compare = useRef<HTMLElement>(null);
  const year = YEAR(profit.period);
  const part = shown === "combined" ? "" : shown === "initial" ? "One-time work" : "Recurring work";
  const ready = profit.sums.combined.profit != null;
  const goTo = (el: HTMLElement | null | undefined, field?: boolean) => {
    el?.scrollIntoView({ block: field ? "center" : "start", behavior: "smooth" });
    (field ? el?.querySelector("input") : el)?.focus({ preventScroll: true });
  };
  const wait = ready ? undefined : "Opens when every cost question is answered";
  const first = (
    <section className="psx-box psx-pad" aria-label="Estimated profit margin">
      <MarginFirst sums={f} period={profit.period} left={profit.missing.length} part={part} narrow={!!question} beside={views && <div className="mt-4">{views}</div>} />
      <div className="psx-row psx-wrap mt-6">
        <button type="button" className={ready ? "btn-primary" : "btn-secondary"} disabled={!ready} title={wait} onClick={() => goTo(compare.current)}>
          <Columns3 size={16} aria-hidden /> Compare scenarios
        </button>
        <button type="button" className="btn-secondary" disabled={!ready} title={wait} onClick={() => goTo(target.current, true)}>
          <Target size={16} aria-hidden /> Find price for target margin
        </button>
      </div>
      <div className="psx-facts psx-checked">
        <FactFold label="Details" value="" open={more} onToggle={() => setMore(!more)}>
          <dl>
            <Fact label="Markup on cost">{pct(f.markup)}</Fact>
          </dl>
          <p className="psx-dim pb-3 text-[12.5px]">Margin is profit divided by revenue. Markup is the same profit divided by costs, so it is always the larger number.</p>
        </FactFold>
      </div>
    </section>
  );
  return (
    <div data-testid="worksheet">
      <Head title="Profitability" detail={`${nameOf(p)} / Version ${p.quote?.version ?? 1}`}>
        <span className="psx-tag">
          <LockKeyhole aria-hidden /> Internal only
        </span>
      </Head>
      {failed && <div className="mb-5">{failed}</div>}
      <div className="psx-stack">
        {question ? (
          <div className="psx-columns psx-even">
            {first}
            {question}
          </div>
        ) : (
          first
        )}
        {ready && (
          <section ref={compare} tabIndex={-1} className="psx-box psx-pad scroll-mt-[80px]" aria-label="Compare scenarios">
            <h2 className="psx-title mb-3">Compare scenarios</h2>
            {scenarios}
          </section>
        )}
        <div className="psx-columns">
          <div className="psx-stack">
            {assumed}
            <section className="psx-box psx-pad" aria-label="Price and profit worksheet">
              <div className="psx-kicker">Price and profit worksheet</div>
              <h2 className="psx-title mt-3">{work}</h2>
              {cadence && <p className="psx-sub !mt-1">{cadence}</p>}
              <hr className="psx-line" />
              <div className="psx-spread">
                <h3 className="psx-small">{year ? "Annual revenue" : "Revenue"}</h3>
                {(!year || part) && <span className="psx-dim text-[13px]">{part || `Over ${profit.period}`}</span>}
              </div>
              {revenue}
              <h3 className="psx-small mt-5">Estimated costs</h3>
              {costs.map((g) => (
                <div key={g.key}>{g.lines}</div>
              ))}
              <div className="psx-entry">
                <div>
                  <span className="psx-dim flex-1">Total costs</span>
                  <b className="num">{f.expenses != null ? usd(f.expenses) : `${usd(f.known)} so far`}</b>
                </div>
              </div>
              <div className="mt-5">{usual}</div>
            </section>
          </div>
          <div className="psx-stack">
            {onNegotiate && (
              <section className="psx-box psx-pad" aria-label="When the customer asks">
                <h3 className="psx-small">The customer wants another price or more work?</h3>
                <p className="psx-sub">Compare your answers before you give one.</p>
                <button type="button" className="btn-secondary mt-4 w-full" onClick={onNegotiate}>
                  <Handshake size={16} aria-hidden /> Compare in Negotiation
                </button>
              </section>
            )}
            {review}
            <button type="button" className="btn-secondary w-full" onClick={onReview}>
              <FileCheck2 size={16} aria-hidden /> Review original proposal
            </button>
            <p className="psx-dim px-1 text-[12.5px] leading-relaxed">{apart}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
