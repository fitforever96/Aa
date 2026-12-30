"use client";

import type { ReactNode } from "react";
import { FileCheck2, Handshake, LockKeyhole } from "lucide-react";
import { devicesText, type Group, type Profit, type Sums, type View } from "@/lib/engine/profit";
import { hrs, pct, usd } from "@/lib/profit/format";
import { deviceShort } from "@/lib/quote/devices";
import type { Proposal } from "@/lib/types";
import { Fact, MarginBar } from "./Figures";
import { Head, nameOf } from "./Frame";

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
  return [`${devicesText(d.perVisit, d.tag)} at each visit`, `${job.cadence}, ${d.perVisit < d.total ? `rotating all ${d.total.toLocaleString("en-US")} ${short}` : `all ${d.total.toLocaleString("en-US")} ${short} at every visit`}`];
}

/** Profitability: the real worksheet, line by line, next to what it leaves. */
export function DeskProfit({
  p,
  profit,
  sums: f,
  shown,
  waiting,
  views,
  failed,
  question,
  assumed,
  revenue,
  costs,
  usual,
  trying,
  review,
  apart,
  onNegotiate,
  onReview,
}: {
  p: Proposal;
  profit: Profit;
  sums: Sums;
  shown: View;
  waiting?: string;
  views: ReactNode;
  failed: ReactNode;
  question: ReactNode;
  assumed: ReactNode;
  revenue: ReactNode;
  costs: { key: Group; lines: ReactNode }[];
  usual: ReactNode;
  trying: ReactNode;
  review: ReactNode;
  apart: ReactNode;
  onNegotiate?: () => void;
  onReview: () => void;
}) {
  const [work, cadence] = workOf(profit);
  const year = YEAR(profit.period);
  const part = shown === "combined" ? "" : shown === "initial" ? "One-time work" : "Recurring work";
  return (
    <div data-testid="worksheet">
      <Head title="Profitability" detail={`${nameOf(p)} / Version ${p.quote?.version ?? 1}`}>
        <span className="psx-tag">
          <LockKeyhole aria-hidden /> Internal only
        </span>
      </Head>
      {failed && <div className="mb-5">{failed}</div>}
      <div className="psx-columns">
        <div className="psx-stack">
          {question}
          {assumed}
          <section className="psx-box psx-pad" aria-label="Price and profit worksheet">
            <div className="psx-spread">
              <div className="psx-kicker">Price and profit worksheet</div>
              {views}
            </div>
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
          <section className="psx-box psx-pad" aria-label="Estimated profit">
            <div aria-live="polite" data-testid="profit-figures">
              <div className="psx-kicker">{year && !part ? "Estimated annual profit" : "Estimated profit"}</div>
              <div className="psx-major mt-5" data-tone={f.profit == null ? "none" : f.profit < 0 ? "loss" : "neutral"}>
                {usd(f.profit)}
              </div>
              <p className="psx-sub !mt-1">{f.profit == null ? waiting : [f.profit < 0 && "A loss", hrs(f.hours) !== "—" && `${hrs(f.hours)} of labor`.replace(" h ", " hours ")].filter(Boolean).join(" · ")}</p>
              <div className="mt-5">
                <MarginBar label="Profit margin" value={f.margin} tone={f.margin != null && f.margin < 0 ? "loss" : "good"} />
              </div>
              <hr className="psx-line !mb-1" />
              <dl>
                <Fact label="Revenue">{usd(f.revenue)}</Fact>
                <Fact label="Estimated expenses">{f.expenses == null && f.known > 0 ? `${usd(f.known)} so far` : usd(f.expenses)}</Fact>
                <Fact label="Markup on cost">{pct(f.markup)}</Fact>
              </dl>
            </div>
            {onNegotiate && (
              <>
                <hr className="psx-line !mt-1" />
                <h3 className="psx-small">What if the scope changes?</h3>
                <p className="psx-sub">If the customer asks for a lower price or more work, compare your options before you answer.</p>
                <button type="button" className={`${question ? "btn-secondary" : "btn-primary"} mt-5 w-full`} onClick={onNegotiate}>
                  <Handshake size={16} aria-hidden /> Compare in Negotiation
                </button>
              </>
            )}
          </section>
          {trying}
          {review}
          <button type="button" className="btn-secondary w-full" onClick={onReview}>
            <FileCheck2 size={16} aria-hidden /> Review original proposal
          </button>
          <p className="psx-dim px-1 text-[12.5px] leading-relaxed">{apart}</p>
        </div>
      </div>
    </div>
  );
}
