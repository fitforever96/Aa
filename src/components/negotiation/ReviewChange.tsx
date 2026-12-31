"use client";

import { AlertTriangle, FileText } from "lucide-react";
import { Callout, Card, SectionTitle, Segmented } from "@/components/ui";
import { Comparison } from "@/components/chat/CompareSheet";
import type { Preview } from "@/lib/negotiation/apply";
import type { FirstChange, Path } from "@/lib/negotiation/options";
import { formatMoney } from "@/lib/engine/money";
import { hrs, hrsChange, pct, ptsChange, usd, usdChange } from "@/lib/profit/format";

/** The exact change, side by side, before anything is saved. */
export function ReviewChange({ v, x, keep, sure, onSure, linked = [], keepFirst = false, onKeepFirst }: { v: Preview; x: Path; keep: Path; sure: boolean; onSure: (on: boolean) => void; /** An initial service that is a multiple of the price that changes. */ linked?: FirstChange[]; keepFirst?: boolean; onKeepFirst?: (on: boolean) => void }) {
  const [a, b] = [keep.profit.sums.combined, x.profit.sums.combined];
  const rows = [
    ["Revenue", usd(a.revenue), usd(b.revenue), usdChange(x.change.revenue)],
    ["Labor", hrs(a.hours), hrs(b.hours), hrsChange(x.change.hours)],
    ["Est. profit", usd(a.profit), usd(b.profit), usdChange(x.change.profit)],
    ["Margin", pct(a.margin), pct(b.margin), ptsChange(x.change.margin)],
  ];
  const moving = linked.filter((f) => !f.stays);
  const staying = linked.filter((f) => f.stays);
  return (
    <div className="space-y-5">
      <Comparison before={v.before} after={v.after} />
      {staying.length > 0 && (
        <Callout tone="warn" title="The initial service keeps its price">
          {staying.map((f) => (
            <p key={f.programId} data-testid="linked-stays">
              {f.name && `${f.name}: `}
              The initial service stays {formatMoney(f.from)}. A monthly price has no price per service to multiply.
            </p>
          ))}
        </Callout>
      )}
      {moving.length > 0 && (
        <Callout tone="warn" title="The initial service is tied to this price">
          {moving.map((f) => (
            <p key={f.programId} data-testid="linked-first">
              {f.name && `${f.name}: `}
              {f.times} the regular price goes from {formatMoney(f.from)} to {formatMoney(f.to)}. Equipment stays as it is.
            </p>
          ))}
          <Segmented
            className="mt-2.5 max-w-[460px]"
            value={keepFirst ? "keep" : "follow"}
            onChange={(v2) => onKeepFirst?.(v2 === "keep")}
            options={[
              { value: "follow", label: moving.length === 1 ? `Change to ${formatMoney(moving[0].to)}` : "Change them too" },
              { value: "keep", label: moving.length === 1 ? `Keep ${formatMoney(moving[0].from)}` : "Keep them" },
            ]}
          />
        </Callout>
      )}
      <div>
        <div className="hud-section mb-2">Internal figures · {keep.profit.period}</div>
        <Card pad={false} className="overflow-hidden">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="hud-mono text-left text-[10px] uppercase text-ink3">
                <th className="px-4 py-2 font-normal">
                  <span className="sr-only">Figure</span>
                </th>
                <th className="py-2 pr-2 text-right font-normal">Now</th>
                <th className="py-2 pr-2 text-right font-normal text-ok">After</th>
                <th className="py-2 pr-4 text-right font-normal">Change</th>
              </tr>
            </thead>
            <tbody className="divide-hair">
              {rows.map(([label, now, then, change]) => (
                <tr key={label}>
                  <th scope="row" className="px-4 py-2 text-left font-medium text-ink2">
                    {label}
                  </th>
                  <td className="num py-2 pr-2 text-right text-ink2">{now}</td>
                  <td className="num py-2 pr-2 text-right font-semibold">{then}</td>
                  <td className="num py-2 pr-4 text-right text-ink3">{change === "No change" ? "Same" : change}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      <div>
        <SectionTitle>What this updates</SectionTitle>
        <ul className="card divide-hair overflow-hidden">
          {v.impact.map((i) => (
            <li key={i.title} className="flex gap-3 px-4 py-3">
              {i.tone === "warn" ? <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" /> : <FileText size={16} className="mt-0.5 shrink-0 text-ink3" />}
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold">{i.title}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-ink2">{i.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {v.open.length > 0 && (
        <Callout tone="warn" title="Still to settle afterwards">
          {v.open.map((f) => (
            <p key={f.id}>
              “{f.sentence}” {f.consequence}
            </p>
          ))}
        </Callout>
      )}
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border hairline px-4 py-3.5">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--red))]" checked={sure} onChange={(e) => onSure(e.target.checked)} />
        <span>
          <span className="block text-[14px] font-semibold leading-snug">The customer agreed to this, and I’m authorized to change these terms.</span>
          <span className="mt-1 block text-[12.5px] leading-snug text-ink3">The app has no sign-in, so this is your word, not a verified approval. Locked prices in this list are replaced.</span>
        </span>
      </label>
    </div>
  );
}
