"use client";

import { useState, type ReactNode } from "react";
import clsx from "clsx";
import { Download, Maximize2, Share } from "lucide-react";
import { Card, Spinner } from "@/components/ui";
import { PageViewer } from "@/components/PageViewer";
import { useToast } from "@/components/shell/Toast";
import { LENGTH_OPTIONS } from "@/lib/pdf/condense";
import type { CustomerPdf } from "@/lib/useCustomerPdf";
import type { DocLength, Proposal } from "@/lib/types";

const NEXT_LENGTH: Partial<Record<DocLength, DocLength>> = { one_page: "two_page", two_page: "short", short: "full" };
const nameOf = (l: DocLength) => LENGTH_OPTIONS.find((o) => o.value === l)?.label ?? "";
const countOf = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

/** "2 pages, portrait, fitted" while it is ready, or that it is being made. */
export function DocumentStatus({ proposal, doc }: { proposal: Proposal; doc: CustomerPdf }) {
  const length = proposal.document.options.length ?? "full";
  const count = countOf(doc.pdf?.previews.length ?? 0);
  return (
    <span className="flex items-center gap-1.5 font-normal normal-case tracking-normal" aria-live="polite">
      {doc.rendering ? (
        <>
          <Spinner size={12} /> <span className="hud-mono text-[10px] uppercase">Rendering</span>
        </>
      ) : (
        doc.pdf && (
          <span className="hud-mono whitespace-nowrap text-[10px] uppercase">
            {count}
            <span className="max-[359px]:hidden">
              {" "}
              · {(proposal.document.options.layout ?? "story") === "story" ? "portrait" : "landscape"} · {nameOf(length) === count ? "fitted" : nameOf(length)}
            </span>
          </span>
        )
      )}
    </span>
  );
}

/** The finished document wherever it is shown: its pages, what holds it back, and one way to send it. */
export function DocumentCard({ proposal, doc, fresh, onLength, mayExport, settle = "below", children }: { proposal: Proposal; doc: CustomerPdf; fresh?: boolean; onLength: (l: DocLength) => void; /** A last question before the file leaves the app. */ mayExport?: () => boolean; /** Where the points that hold it back are listed. */ settle?: string; children?: ReactNode }) {
  const toast = useToast();
  const [viewer, setViewer] = useState<number | null>(null);
  const pages = doc.pdf?.previews ?? [];
  const length = proposal.document.options.length ?? "full";
  const over = doc.current && doc.pdf?.fit && !doc.pdf.fit.fits ? NEXT_LENGTH[length] : undefined;

  const send = async (mode: "share" | "download") => {
    if (mayExport && !mayExport()) return;
    const r = await doc.exportPdf(mode);
    if (mode === "share" && r === "downloaded") toast("Sharing isn’t available here. The PDF was downloaded instead.", "info");
  };

  return (
    <Card hud pad={false} className="overflow-hidden">
      {children}
      <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto p-3 [scrollbar-width:none]">
        {pages.length === 0 && !doc.error && [0, 1].map((i) => <div key={i} className="doc-skeleton relative aspect-[8.5/11] w-[46%] shrink-0 overflow-hidden rounded-lg bg-surface2 sm:w-[32%]" />)}
        {pages.map((src, i) => (
          <button key={`${doc.pdf?.key}:${i}`} onClick={() => setViewer(i)} className={clsx("doc-page relative w-[46%] shrink-0 snap-start overflow-hidden rounded-lg border border-white/10 bg-white sm:w-[32%]", fresh && "doc-scan")} style={{ animationDelay: `${i * 90}ms` }} aria-label={`Open page ${i + 1}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`Page ${i + 1}`} className={clsx("block w-full transition-opacity duration-300", !doc.current && "opacity-40")} />
            <span className="hud-mono absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] text-white/85">{String(i + 1).padStart(2, "0")}</span>
          </button>
        ))}
      </div>
      {doc.error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-t hairline px-4 py-3 text-[13.5px] text-warn">
          <span className="min-w-0 flex-1">The PDF couldn’t be made: {doc.error}</span>
          <button className="btn-secondary !py-2 text-[13px]" onClick={doc.render}>
            Try again
          </button>
        </div>
      )}
      {over && (
        <div role="status" className="flex flex-wrap items-center gap-3 border-t hairline px-4 py-3 text-[13.5px]">
          <span className="min-w-0 flex-1 text-ink2">
            Everything you sold doesn’t fit on {nameOf(length).toLowerCase()}. It needs {countOf(pages.length)}.
          </span>
          <button className="btn-secondary !py-2 text-[13px]" onClick={() => onLength(over)}>
            Use {nameOf(over).toLowerCase()}
          </button>
        </div>
      )}
      <div className="grid grid-cols-[1fr_auto_auto] gap-2 border-t hairline p-3">
        <button className="btn-primary !py-3" disabled={!doc.canExport} onClick={() => void send("share")}>
          <Share size={17} /> Send PDF
        </button>
        <button className="btn-secondary !px-3.5" disabled={!doc.canExport} onClick={() => void send("download")} aria-label="Download PDF">
          <Download size={17} />
        </button>
        <button className="btn-secondary !px-3.5" disabled={!doc.pdf} onClick={() => setViewer(0)} aria-label="View full size">
          <Maximize2 size={17} />
        </button>
      </div>
      {doc.current && doc.blocking.length > 0 && <p className="border-t hairline px-4 py-2.5 text-[12.5px] leading-snug text-warn">You can read the draft, but it can’t be sent until the points {settle} are settled.</p>}
      {viewer != null && pages.length > 0 && <PageViewer pages={pages} start={viewer} title={proposal.customer.name || proposal.title} onClose={() => setViewer(null)} />}
    </Card>
  );
}
