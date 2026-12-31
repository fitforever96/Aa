"use client";

import { Rolling } from "@/components/motion";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight, Calculator, Percent } from "lucide-react";
import clsx from "clsx";
import { db } from "@/lib/db";
import { Badge, Card, MoneyField, NumberField, Page, PageHeader, Row, SectionTitle, Spinner } from "@/components/ui";
import { DEFAULT_ASSUMPTIONS } from "@/lib/engine/assumptions";
import { formatHours, formatMinutes, formatMoney, laborCents } from "@/lib/engine/money";
import { priceProposal } from "@/lib/engine/pricing";
import { useSettings } from "@/lib/client";
import { Head, mainPrice, Section, TopBar } from "@/components/desktop/Frame";
import { keep, useHost } from "@/components/desktop/keep";
import { useDesktopLook } from "@/components/desktop/useDesktopLook";
import { margin } from "@/lib/desktop/margin";
import { onDesktop } from "@/lib/desktop/scope";
import { useFrame } from "@/lib/desktop/view";
import { profitOf } from "@/lib/engine/profit";
import { sheetKey } from "@/lib/private";
import { usd } from "@/lib/profit/format";
import type { Sheet } from "@/lib/profit/sheet";
import type { Proposal } from "@/lib/types";
import { QuickProfit } from "@/components/profit/QuickProfit";
import { ProfitSheet } from "@/components/profit/ProfitSheet";
import { NEW_QUICK, loadQuick, proposalFromQuick, quickProposal, saveQuick, type Quick } from "@/lib/profit/quick";

export default function Estimates() {
  const router = useRouter();
  const settings = useSettings();
  const version = useLiveQuery(async () => (settings ? db().assumptionVersions.get(settings.activeAssumptionsVersionId) : undefined), [settings?.activeAssumptionsVersionId]);
  const proposals = useLiveQuery(() => db().proposals.orderBy("updatedAt").reverse().toArray(), []);
  const catalog = useLiveQuery(() => db().equipment.toArray(), []);
  const [q, setQ] = useState<Quick>(NEW_QUICK);
  const touched = useRef(false);
  useEffect(
    () =>
      void loadQuick()
        .then((x) => touched.current || setQ(x))
        .catch(() => {}),
    [],
  );
  /** What was entered is still there the next time, without a save button. */
  const change = (next: Quick) => {
    touched.current = true;
    setQ(next);
    void saveQuick(next).catch(() => {});
  };
  const { tin, stations: st } = q;
  const [asked, setProfitOf] = useState<string | null>(null);
  const shown = proposals?.find((p) => p.id === asked);
  const [rate, setRate] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const a = version?.assumptions;
  const r = rate ?? a?.laborRateCentsPerHour ?? DEFAULT_ASSUMPTIONS.laborRateCentsPerHour;
  const tinMin = tin * (a?.tinCatServiceMinutes ?? 1);
  const stMin = st * (a?.baitStationServiceMinutes ?? 2);

  const openFull = async () => {
    if (!settings || !version || !catalog) return;
    setBusy(true);
    const p = await proposalFromQuick(q, quickProposal(q, settings, version, catalog), catalog);
    router.push(`/proposal?id=${p.id}&step=0`);
  };

  // On a computer the page is part of the sales workspace, and what a job would leave stands next to the work it takes.
  const desk = useDesktopLook("estimates");
  useFrame(desk ? "estimates" : null, null);
  const hosts = [useHost(), useHost()];
  const margins = useMargins(proposals);
  const [calculator, keptCalculator] = keep(
    hosts[0],
    <Card hud className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <NumberField label="Tin Cats" value={tin} stepper onChange={(v) => change({ ...q, tin: v ?? 0 })} hint={`${a?.tinCatServiceMinutes ?? 1} min each · confirmed`} />
        <NumberField label="Exterior bait stations" value={st} stepper onChange={(v) => change({ ...q, stations: v ?? 0 })} hint={`${a?.baitStationServiceMinutes ?? 2} min each · confirmed`} />
        <MoneyField label="Rate / hour" cents={rate} onChange={setRate} placeholder={((a?.laborRateCentsPerHour ?? DEFAULT_ASSUMPTIONS.laborRateCentsPerHour) / 100).toFixed(2)} className="col-span-2 sm:col-span-1" />
      </div>
      <div className="divide-hair rounded-xl border hairline px-3.5">
        <Row label={`${tin} Tin Cats × ${a?.tinCatServiceMinutes ?? 1} min`} value={formatMinutes(tinMin)} />
        <Row label={`${st} stations × ${a?.baitStationServiceMinutes ?? 2} min`} value={formatMinutes(stMin)} />
        <Row strong label="Device-service labor" value={formatMinutes(tinMin + stMin)} />
        <Row
          strong
          label={`At ${formatMoney(r)}/hr`}
          value={
            <span className="num font-display text-[22px] font-bold">
              <Rolling value={laborCents(tinMin + stMin, r)} format={(c) => formatMoney(c)} />
            </span>
          }
          sub={`${tinMin + stMin} min ÷ 60 × ${formatMoney(r)}`}
        />
      </div>
      <p className="text-[12px] text-ink3">Equipment handling only. Walking, inspection, treatment, setup and documentation are estimated in the full estimator.</p>
      <button className="btn-secondary w-full sm:w-auto" disabled={busy} onClick={openFull}>
        {busy ? <Spinner /> : <Calculator size={17} />} Full physical-service estimate <ArrowRight size={17} />
      </button>
    </Card>,
  );
  const [quick, keptQuick] = keep(hosts[1], settings && version && catalog && <QuickProfit q={q} onChange={change} settings={settings} version={version} catalog={catalog} />);
  const list = (
    <Card pad={false} className="divide-hair overflow-hidden">
      {proposals?.length === 0 && <div className="p-4 text-[13px] text-ink3">No proposals yet.</div>}
      {proposals?.map((p) => {
        const rs = priceProposal(p);
        const rec = rs.find((x) => x.recurring);
        const pt = rec?.recurring ?? rs[0]?.initial;
        const mins = rec ? rec.estimate.recurring.technicianMinutes : (rs[0]?.estimate.initial.technicianMinutes ?? 0);
        return (
          <div key={p.id} className="flex items-center transition hover:bg-surface2/50">
            <Link href={`/proposal?id=${p.id}&step=4`} className="block min-w-0 flex-1 py-3 pl-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold">{p.customer.name || p.property.name || p.title}</div>
                  <div className="text-[12px] text-ink3">
                    {p.programs.length} program{p.programs.length > 1 ? "s" : ""} · {formatHours(mins)} technician time · {rs[0]?.estimate.confidence.level} confidence
                  </div>
                </div>
                {margins?.has(p.id) ? (
                  <div className="shrink-0 text-right">
                    <div className={clsx("num text-[17px] font-bold", (margins.get(p.id)!.profit ?? 0) < 0 && "text-red")}>{margins.get(p.id)!.margin} margin</div>
                    <div className="num text-[12px] text-ink3">{[usd(margins.get(p.id)!.profit), mainPrice(p)].filter(Boolean).join(" · ")}</div>
                  </div>
                ) : (
                  <div className="shrink-0 text-right">
                    <div className="num text-[15px] font-semibold">{pt ? formatMoney(pt.finalCents) : "—"}</div>
                    {pt?.overrideCents != null && <div className={clsx("num text-[11.5px]", pt.belowTarget ? "text-warn" : "text-ink3")}>{formatMoney(pt.effectiveHourlyYieldCents)}/hr yield</div>}
                    {pt?.overrideCents == null && <Badge>Calculated</Badge>}
                  </div>
                )}
              </div>
            </Link>
            <button className="btn-ghost mx-1.5 !px-3 text-red" aria-label={`Check profitability of ${p.customer.name || p.property.name || p.title}`} title="Check profitability" onClick={() => setProfitOf(p.id)}>
              <Percent size={17} />
            </button>
          </div>
        );
      })}
    </Card>
  );
  const over = shown && <ProfitSheet proposal={shown} onClose={() => setProfitOf(null)} onQuote={() => router.push(`/proposal?id=${shown.id}&step=5`)} />;
  return (
    <>
      {desk ? (
        <>
          <TopBar from={<span>Workspace</span>} at="Estimates" />
          <Page className="psx-main">
            <Head title="Estimates" detail="What a job takes and what it leaves, before there is a proposal" />
            <div className="psx-columns psx-even !items-start">
              <section aria-label="Price and profit">
                <h2 className="psx-title mb-3">Price and profit</h2>
                {quick}
              </section>
              <section aria-label="Device labor">
                <h2 className="psx-title mb-3">Device labor</h2>
                {calculator}
              </section>
            </div>
            <Section title="Estimates by proposal">{list}</Section>
            {over}
          </Page>
        </>
      ) : (
        <>
          <PageHeader title="Estimates" eyebrow="Labor & pricing" />
          <Page>
            <SectionTitle>Device labor calculator</SectionTitle>
            {calculator}

            <SectionTitle>Price &amp; Profit</SectionTitle>
            {quick}

            <SectionTitle>Estimates by proposal</SectionTitle>
            {list}
            {over}
          </Page>
        </>
      )}
      {keptCalculator}
      {keptQuick}
    </>
  );
}

/** The margin of every proposal whose costs are complete. Worked out on this device, for the desktop's list only. */
function useMargins(proposals: Proposal[] | undefined): Map<string, { margin: string; profit: number }> | null {
  const items = useLiveQuery(() => db().equipment.toArray(), []);
  const sheets = useLiveQuery(async () => (onDesktop() ? new Map((await db().meta.where("key").startsWith(sheetKey("")).toArray()).map((r) => [r.key.slice(sheetKey("").length), (r.value as Sheet).costs])) : null), []);
  return useMemo(() => {
    if (!sheets || !items) return null;
    return new Map(
      (proposals ?? []).flatMap((p) => {
        const costs = sheets.get(p.id);
        const f = costs && profitOf(p, costs, items).sums.combined;
        return f && f.margin != null && f.profit != null ? [[p.id, { margin: margin(f.margin), profit: f.profit }] as const] : [];
      }),
    );
  }, [proposals, sheets, items]);
}
