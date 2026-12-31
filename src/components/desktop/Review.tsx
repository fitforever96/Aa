"use client";

import type { ReactNode } from "react";
import { ClipboardCheck, ScanSearch, Share } from "lucide-react";
import Link from "next/link";
import { useSend } from "@/components/DocumentCard";
import { approvalState } from "@/lib/actions";
import type { CustomerPdf } from "@/lib/useCustomerPdf";
import type { Proposal } from "@/lib/types";
import { Head, nameOf } from "./Frame";
import { STATUS_ID } from "./ReviewStatus";

/** Proposal review: the customer's real document next to whether it can go out, and what to do when it can't. */
export function DeskReview({ p, doc, mayExport, onHandoff, document, quality, tools, maps, status, kept }: { p: Proposal; doc: CustomerPdf; mayExport: () => boolean; onHandoff: () => void; document: ReactNode; quality: ReactNode; tools: ReactNode; maps: ReactNode; status: ReactNode; kept: ReactNode }) {
  const send = useSend(doc, mayExport);
  // The red button is the next step: the customer's PDF until there is a deal, the branch afterwards.
  const deal = !!p.sold || ["approved", "sent", "active"].includes(p.status);
  return (
    <>
      <Head title="Proposal review" detail={`${nameOf(p)} / Customer preview`}>
        <button type="button" className={deal ? "btn-secondary" : "btn-primary"} disabled={!doc.canExport} aria-describedby={STATUS_ID} onClick={() => void send("share")}>
          <Share size={16} /> Send PDF
        </button>
        <button type="button" className={deal ? "btn-primary" : "btn-secondary"} onClick={onHandoff}>
          <ClipboardCheck size={16} /> Prepare handoff
        </button>
      </Head>
      <div className="psx-columns">
        <section aria-label="Customer proposal" className="min-w-0">
          {document}
        </section>
        <div className="psx-stack">
          <section className="psx-box psx-pad" aria-label="Quality review">
            {quality}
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
            <Link href={`/intel?proposal=${encodeURIComponent(p.id)}`} className="btn-secondary mt-5 w-full">
              <ScanSearch size={16} aria-hidden /> Open Pest Intelligence
            </Link>
          </section>
          <section className="psx-box psx-pad" aria-label="Internal tools">
            <div className="psx-kicker">Internal tools</div>
            <div className="psx-row psx-wrap mt-[18px]">{tools}</div>
          </section>
          {maps}
          {status}
          {kept}
        </div>
      </div>
    </>
  );
}
