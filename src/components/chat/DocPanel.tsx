"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ChevronRight, Download, Layers, Maximize2, Scale, Share, TrendingUp } from "lucide-react";
import { Card, Spinner } from "@/components/ui";
import { PageViewer } from "@/components/PageViewer";
import { useToast } from "@/components/shell/Toast";
import { MatchCard } from "./MatchCard";
import { SectionsSheet } from "./SectionsSheet";
import type { EngineState } from "@/lib/client";
import { LENGTH_OPTIONS } from "@/lib/pdf/condense";
import { useCustomerPdf } from "@/lib/useCustomerPdf";
import { openQuestion } from "@/lib/quote/understood";
import type { Finding } from "@/lib/quote/match";
import type { DocLength, Proposal } from "@/lib/types";

const NEXT_LENGTH: Partial<Record<DocLength, DocLength>> = { one_page: "two_page", two_page: "short", short: "full" };
const nameOf = (l: DocLength) => LENGTH_OPTIONS.find((o) => o.value === l)?.label ?? "";

/** The finished document under the conversation: pages, checks, and one way to send it. */
export function DocPanel({ proposal, paused, fresh, engine, onAnswer, onLength, onNegotiate }: { proposal: Proposal; paused: boolean; fresh: boolean; engine: EngineState; onAnswer: () => void; onLength: (l: DocLength) => void; onNegotiate: (f?: Finding) => void }) {
  const toast = useToast();
  const doc = useCustomerPdf(proposal, { paused });
  const [viewer, setViewer] = useState<number | null>(null);
  const [sections, setSections] = useState(false);
  const pages = doc.pdf?.previews ?? [];
  const length = proposal.document.options.length ?? "full";
  const portrait = (proposal.document.options.layout ?? "story") === "story";
  const count = `${pages.length} ${pages.length === 1 ? "page" : "pages"}`;
  const over = doc.current && doc.pdf?.fit && !doc.pdf.fit.fits ? NEXT_LENGTH[length] : undefined;
  const open = useMemo(() => openQuestion(proposal), [proposal]);
  const complete = !open?.blocking;

  const send = async (mode: "share" | "download") => {
    const r = await doc.exportPdf(mode);
    if (mode === "share" && r === "downloaded") toast("Sharing isn’t available here. The PDF was downloaded instead.", "info");
  };

  return (
    <section className="mt-5" aria-label="Document">
      <div className="hud-section mb-2.5 flex items-center">
        <span>Document</span>
        <span className="ml-auto flex items-center gap-1.5 font-normal normal-case tracking-normal" aria-live="polite">
          {doc.rendering ? (
            <>
              <Spinner size={12} /> <span className="hud-mono text-[10px] uppercase">Rendering</span>
            </>
          ) : (
            doc.pdf && (
              <span className="hud-mono text-[10px] uppercase">
                {count} · {portrait ? "portrait" : "landscape"} · {nameOf(length) === count ? "fitted" : nameOf(length)}
              </span>
            )
          )}
        </span>
      </div>
      <Card hud pad={false} className="overflow-hidden">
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
              Everything you sold doesn’t fit on {nameOf(length).toLowerCase()}. It needs {count}.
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
        {doc.current && doc.blocking.length > 0 && <p className="border-t hairline px-4 py-2.5 text-[12.5px] leading-snug text-warn">You can read the draft, but it can’t be sent until the points below are settled.</p>}
      </Card>

      {doc.report && (
        <div className="mt-3">
          <MatchCard proposal={proposal} report={doc.report} checking={!doc.current && !doc.error} busy={paused} onAnswer={onAnswer} onModel={onNegotiate} />
        </div>
      )}

      <nav className="card divide-hair mt-3 overflow-hidden" aria-label="Next">
        <Link href={`/proposal?id=${proposal.id}&step=8`} className="flex min-h-[48px] items-center gap-3 px-4 py-3 text-[14px] font-semibold hover:bg-surface2/60">
          <TrendingUp size={17} className="text-ink3" /> <span className="flex-1">Check profitability</span> <ChevronRight size={16} className="text-ink3" />
        </Link>
        {complete && (
          <button className="flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left text-[14px] font-semibold hover:bg-surface2/60" onClick={() => onNegotiate()}>
            <Scale size={17} className="text-ink3" /> <span className="flex-1">Negotiate</span> <ChevronRight size={16} className="text-ink3" />
          </button>
        )}
        {portrait && (
          <button className="flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left text-[14px] font-semibold hover:bg-surface2/60" onClick={() => setSections(true)}>
            <Layers size={17} className="text-ink3" /> <span className="flex-1">Rewrite or lock a section</span> <ChevronRight size={16} className="text-ink3" />
          </button>
        )}
      </nav>
      <p className="mt-2.5 text-center text-[12.5px] text-ink3">
        <Link href={`/proposal?id=${proposal.id}&step=0`} className="inline-block py-1.5 font-medium text-red">
          Edit details
        </Link>{" "}
        ·{" "}
        <Link href={`/proposal?id=${proposal.id}&step=7`} className="inline-block py-1.5 font-medium text-red">
          Review and approve
        </Link>
      </p>
      <SectionsSheet proposal={proposal} open={sections} onClose={() => setSections(false)} engine={engine} />
      {viewer != null && pages.length > 0 && <PageViewer pages={pages} start={viewer} title={proposal.customer.name || proposal.title} onClose={() => setViewer(null)} />}
    </section>
  );
}
