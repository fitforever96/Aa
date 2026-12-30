"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle, Check, ClipboardCheck, ScanSearch, Share, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useSend } from "@/components/DocumentCard";
import { approvalState } from "@/lib/actions";
import { coreCheck } from "@/lib/composer/changes";
import type { CustomerPdf } from "@/lib/useCustomerPdf";
import type { Proposal } from "@/lib/types";
import { FactFold } from "./Fold";
import { Head, nameOf, Square } from "./Frame";

/** Proposal review: the customer's real document next to what was checked in it. */
export function DeskReview({ p, doc, mayExport, onHandoff, alert, document, checks, tools, status, kept }: { p: Proposal; doc: CustomerPdf; mayExport: () => boolean; onHandoff: () => void; alert: ReactNode; document: ReactNode; checks: ReactNode; tools: ReactNode; status: ReactNode; kept: ReactNode }) {
  const send = useSend(doc, mayExport);
  const [open, setOpen] = useState(false);
  const core = coreCheck(p);
  const there = core.filter((c) => c.ok).length;
  return (
    <>
      <Head title="Proposal review" detail={`${nameOf(p)} / Customer preview`}>
        <button type="button" className="btn-secondary" disabled={!doc.canExport} onClick={() => void send("share")}>
          <Share size={16} /> Send PDF
        </button>
        <button type="button" className="btn-primary" onClick={onHandoff}>
          <ClipboardCheck size={16} /> Prepare handoff
        </button>
      </Head>
      {alert && <div className="mb-5">{alert}</div>}
      <div className="psx-columns">
        <section aria-label="Customer proposal" className="min-w-0">
          {document}
        </section>
        <div className="psx-stack">
          <section className="psx-box psx-pad" aria-label="Quality review">
            <div className="psx-row">
              <Square icon={ShieldCheck} hot />
              <h2 className="psx-title">Quality review</h2>
            </div>
            <p className="psx-dim mt-5" aria-live="polite">
              {doc.current ? "Results for this version of the document" : doc.error ? "The PDF couldn’t be made" : "Checking the finished PDF"}
            </p>
            <div className="psx-facts">
              <FactFold label="Core checks" value={`${there} / ${core.length}`} tone={there < core.length ? "warn" : undefined} open={open} onToggle={() => setOpen(!open)}>
                <ul className="grid gap-1.5 pb-4 text-[13px] leading-snug">
                  {core.map((c) => (
                    <li key={c.item} className="flex gap-2">
                      {c.ok ? <Check size={14} className="mt-0.5 shrink-0 text-ok" aria-label="There" /> : <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" aria-label="Missing" />}
                      <span>
                        <span className={c.ok ? "text-ink2" : "text-ink"}>{c.item}</span>
                        {c.note && <span className="block text-ink3">{c.note}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </FactFold>
              {checks}
            </div>
            {approvalState(p) === "superseded" && (
              <div className="mt-5">
                <div className="psx-row">
                  <span className="psx-tag" data-tone="warn">
                    Review change
                  </span>
                  <span className="text-[13px]">Changed after the approval</span>
                </div>
                <p className="psx-dim mt-3 text-[13px]">Check the new version before you approve it below.</p>
              </div>
            )}
            <Link href="/intel" className="btn-secondary mt-5 w-full">
              <ScanSearch size={16} aria-hidden /> Open Pest Intelligence
            </Link>
          </section>
          <section className="psx-box psx-pad" aria-label="Internal tools">
            <div className="psx-kicker">Internal tools</div>
            <div className="psx-row psx-wrap mt-[18px]">{tools}</div>
          </section>
          {status}
          {kept}
        </div>
      </div>
    </>
  );
}
