"use client";

import { useState } from "react";
import { useToast } from "@/components/shell/Toast";
import { Badge, Card, MoneyField, Spinner } from "@/components/ui";
import { publishAssumptions } from "@/lib/db";
import { cloneAssumptions } from "@/lib/engine/assumptions";
import { formatMoney } from "@/lib/engine/money";
import type { EstimatingAssumptions } from "@/lib/types";

/** What the rep sells an hour for. New proposals start with it, and the ones that exist keep theirs. */
export function SellRate({ assumptions: a }: { assumptions: EstimatingAssumptions }) {
  const toast = useToast();
  const [cents, setCents] = useState<number | null>(a.laborRateCentsPerHour);
  const [busy, setBusy] = useState(false);
  const same = cents === a.laborRateCentsPerHour && !a.sampleRate;
  const save = async () => {
    if (!cents) return;
    setBusy(true);
    try {
      const { sampleRate: _s, ...next } = cloneAssumptions(a);
      void _s;
      await publishAssumptions({ ...next, laborRateCentsPerHour: cents }, `Hourly sell rate ${formatMoney(cents)}`, new Date().toISOString().slice(0, 10));
      toast(`Saved. New proposals start at ${formatMoney(cents)} an hour.`, "ok");
    } catch {
      toast("That didn’t save. Nothing changed. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <MoneyField label="Hourly sell rate" cents={cents} onChange={setCents} className="w-[190px]" />
        <button type="button" className="btn-primary" disabled={busy || !cents || same} onClick={() => void save()}>
          {busy && <Spinner size={15} />} Save as my default
        </button>
        {a.sampleRate && <span className="pb-3"><Badge tone="warn">Starting rate, not saved by you yet</Badge></span>}
      </div>
      <p className="text-[12.5px] leading-snug text-ink3">Time per service at this rate is the price of a new service. You can use another rate for one proposal in its Labor step. Proposals you already made keep the rate they were made with.</p>
    </Card>
  );
}
