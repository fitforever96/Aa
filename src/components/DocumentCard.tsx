"use client";

import { useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Download, FileCheck2, FilePlus2, Maximize2, Share } from "lucide-react";
import { Card, Spinner } from "@/components/ui";
import { PageViewer } from "@/components/PageViewer";
import { useToast } from "@/components/shell/Toast";
import { PicturesRow } from "@/components/chat/Pictures";
import { attachAgreement, leaveAgreementOut } from "@/lib/composer/papers";
import type { EditResult } from "@/lib/composer/edit";
import { LENGTH_OPTIONS, lengthName } from "@/lib/pdf/condense";
import type { CustomerPdf } from "@/lib/useCustomerPdf";
import type { DocLength, Proposal } from "@/lib/types";
import { Paper } from "@/components/desktop/Paper";
import { STATUS_ID } from "@/components/desktop/ReviewStatus";

type Commit = (run: () => Promise<Proposal>) => Promise<Proposal>;

/** The two earlier layouts go one length up. The designed one simply takes the pages it needs. */
const NEXT_LENGTH: Partial<Record<DocLength, DocLength>> = { one_page: "two_page", two_page: "short", short: "full" };
const nameOf = (l: DocLength) => LENGTH_OPTIONS.find((o) => o.value === l)?.label ?? "";
const countOf = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

const listOf = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** "2 pages + 4 map pages, portrait, fitted" while it is ready, or that it is being made. */
export function DocumentStatus({ proposal, doc, plain }: { proposal: Proposal; doc: CustomerPdf; /** Only what the file is. Whether it is being checked is said in one other place. */ plain?: boolean }) {
  const length = lengthName(proposal.document.options);
  const count = countOf(doc.pdf?.qa.pageCount ?? 0);
  const { maps, agreement } = doc.pdf?.behind ?? { maps: 0, agreement: 0 };
  return (
    <span className="flex items-center gap-1.5 font-normal normal-case tracking-normal" aria-live="polite">
      {doc.rendering && !plain ? (
        <>
          <Spinner size={12} /> <span className="hud-mono text-[10px] uppercase">Rendering</span>
        </>
      ) : (
        doc.pdf && (
          <span className="hud-mono whitespace-nowrap text-[10px] uppercase">
            {count}
            {maps > 0 && ` + ${maps} map pages`}
            {agreement > 0 && ` + ${agreement} agreement`}
            <span className={maps ? "max-sm:hidden" : "max-[359px]:hidden"}>
              {" "}
              · {doc.pdf.qa.pages[0]?.wide ? "landscape" : "portrait"} · {length === count ? "fitted" : length}
            </span>
          </span>
        )
      )}
    </span>
  );
}

/** The one way to send the PDF or save it. */
export function useSend(doc: CustomerPdf, mayExport?: () => boolean) {
  const toast = useToast();
  return async (mode: "share" | "download") => {
    if (mayExport && !mayExport()) return;
    const r = await doc.exportPdf(mode);
    if (mode === "share" && r === "downloaded") toast("Sharing isn’t available here. The PDF was downloaded instead.", "info");
  };
}

/** The finished document wherever it is shown: its pages, what holds it back, and one way to send it. */
export function DocumentCard({
  proposal,
  doc,
  fresh,
  onLength,
  mayExport,
  settle = "below",
  commit,
  desk,
  elsewhere = desk,
  children,
}: {
  /** Whether it can go out is said in one place next to the card, so the card doesn't say it as well. */ elsewhere?: boolean;
  /** The large page of the desktop review. Sending is in its heading. */ desk?: boolean;
  proposal: Proposal;
  doc: CustomerPdf;
  fresh?: boolean;
  onLength: (l: DocLength) => void;
  /** A last question before the file leaves the app. */ mayExport?: () => boolean;
  /** Where the points that hold it back are listed. */ settle?: string;
  /** Set where the proposal on screen is a working copy: saves it first and takes over the result. */ commit?: Commit;
  children?: ReactNode;
}) {
  const send = useSend(doc, mayExport);
  const [viewer, setViewer] = useState<number | null>(null);
  const pages = doc.pdf?.previews ?? [];
  // What contradicts the quote is listed under Matches your instructions. Any other reason is said here.
  const held = doc.blocking.filter((c) => !c.id.startsWith("terms_"));
  const { length = "full", layout } = proposal.document.options;
  const fit = doc.current ? doc.pdf?.fit : null;
  const over = fit && !fit.fits ? (layout === "designed" ? "auto" : NEXT_LENGTH[length]) : undefined;
  const left = fit?.fits ? (fit.leftOut ?? []) : [];
  const own = doc.pdf?.qa.pageCount ?? pages.length;
  // A map page is wide and dark. It gets the width that makes it as high as the letter pages in front of it.
  const isMap = (i: number) => i >= own && i < own + (doc.pdf?.behind.maps ?? 0);
  const mapPage = doc.pdf?.qa.pages[0]?.wide ? "w-[57%] bg-[#090c11] sm:w-[39.5%]" : "w-[95%] bg-[#090c11] sm:w-[66%]";
  const said = (
    <>
      {doc.error && !elsewhere && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-t hairline px-4 py-3 text-[13.5px] text-warn">
          <span className="min-w-0 flex-1">{doc.error}</span>
          <button className="btn-secondary !py-2 text-[13px]" onClick={doc.render}>
            Try again
          </button>
        </div>
      )}
      {over && (
        <div role="status" className="flex flex-wrap items-center gap-3 border-t hairline px-4 py-3 text-[13.5px]">
          <span className="min-w-0 flex-1 text-ink2">
            Everything you sold doesn’t fit on {lengthName(proposal.document.options).toLowerCase()}. It needs {countOf(own)}.
          </span>
          <button className="btn-secondary !py-2 text-[13px]" onClick={() => onLength(over)}>
            {over === "auto" ? `Let it use ${countOf(own)}` : `Use ${nameOf(over).toLowerCase()}`}
          </button>
        </div>
      )}
      {left.length > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-3 border-t hairline px-4 py-3 text-[13.5px]">
          <span className="min-w-0 flex-1 text-ink2">
            To stay on {countOf(own)}, {left.length > 3 ? `${left.length} optional parts were` : `${listOf(left)} ${left.length === 1 ? "was" : "were"}`} left out. Everything you sold is in.
          </span>
          <button className="btn-secondary !py-2 text-[13px]" onClick={() => onLength("auto")}>
            Show everything
          </button>
        </div>
      )}
      <PicturesRow proposal={proposal} used={doc.pdf?.used ?? null} commit={commit} />
      {proposal.document.options.show?.agreement && <AgreementRow proposal={proposal} commit={commit} />}
    </>
  );
  const waits = !elsewhere && doc.current && doc.blocking.length > 0 && (
    <div role="status" data-testid="held" className="space-y-1 border-t hairline px-4 py-2.5 text-[12.5px] leading-snug">
      <p className="text-warn">You can read the draft, but it can’t be sent until {held.length === doc.blocking.length ? (held.length === 1 ? "this is settled:" : "these are settled:") : `the points ${settle} are settled.`}</p>
      {held.map((c) => (
        <p key={c.id} className="text-ink2">
          {c.label}. {c.detail}
        </p>
      ))}
    </div>
  );
  const full = viewer != null && pages.length > 0 && <PageViewer pages={pages} start={viewer} title={proposal.customer.name || proposal.title} onClose={() => setViewer(null)} />;

  if (desk)
    return (
      <div className="psx-stack">
        <Paper pages={pages} current={doc.current} failed={!!doc.error} onOpen={setViewer} />
        <Card pad={false} className="overflow-hidden">
          {children}
          {said}
          <div className="flex items-center justify-between gap-2 border-t hairline p-3">
            <DocumentStatus proposal={proposal} doc={doc} plain />
            <div className="psx-row">
              <button className="btn-secondary btn-sm" disabled={!doc.canExport} aria-describedby={STATUS_ID} onClick={() => void send("download")}>
                <Download size={15} /> Download PDF
              </button>
              <button className="btn-secondary btn-sm" disabled={!doc.pdf} onClick={() => setViewer(0)}>
                <Maximize2 size={15} /> Customer preview
              </button>
            </div>
          </div>
        </Card>
        {full}
      </div>
    );
  return (
    <Card hud pad={false} className="overflow-hidden">
      {children}
      <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto p-3 [scrollbar-width:none]">
        {pages.length === 0 && !doc.error && [0, 1].map((i) => <div key={i} className="doc-skeleton relative aspect-[8.5/11] w-[46%] shrink-0 overflow-hidden rounded-lg bg-surface2 sm:w-[32%]" />)}
        {pages.map((src, i) => (
          <button key={`${doc.pdf?.key}:${i}`} onClick={() => setViewer(i)} className={clsx("doc-page relative shrink-0 snap-start overflow-hidden rounded-lg border border-white/10", isMap(i) ? mapPage : "w-[46%] bg-white sm:w-[32%]", fresh && "doc-scan")} style={{ animationDelay: `${i * 90}ms` }} aria-label={`Open page ${i + 1}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`Page ${i + 1}`} className={clsx("block w-full transition-opacity duration-300", !doc.current && "opacity-40")} />
            <span className="hud-mono absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] text-white/85">{String(i + 1).padStart(2, "0")}</span>
          </button>
        ))}
      </div>
      {said}
      <div className="grid grid-cols-[1fr_auto_auto] gap-2 border-t hairline p-3">
        <button className="btn-primary !py-3" disabled={!doc.canExport} aria-describedby={elsewhere ? STATUS_ID : undefined} onClick={() => void send("share")}>
          <Share size={17} /> Send PDF
        </button>
        <button className="btn-secondary !px-3.5" disabled={!doc.canExport} onClick={() => void send("download")} aria-label="Download PDF">
          <Download size={17} />
        </button>
        <button className="btn-secondary !px-3.5" disabled={!doc.pdf} onClick={() => setViewer(0)} aria-label="View full size">
          <Maximize2 size={17} />
        </button>
      </div>
      {waits}
      {full}
    </Card>
  );
}

/** The approved agreement behind the proposal, or one tap to add the file that is missing. */
function AgreementRow({ proposal, commit = (run) => run() }: { proposal: Proposal; commit?: Commit }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const a = proposal.agreement;
  const run = async (what: () => Promise<EditResult>, done: string) => {
    setBusy(true);
    try {
      await commit(async () => (await what()).proposal);
      toast(done, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn’t work. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="group" aria-label="Agreement" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t hairline px-4 py-3 text-[13.5px]">
      {a ? <FileCheck2 size={17} className="shrink-0 text-ok" /> : <FilePlus2 size={17} className="shrink-0 text-warn" />}
      <span className="min-w-0 flex-1 basis-[200px] text-ink2">
        {a ? (
          <>
            <span className="break-words text-ink">{a.name}</span> goes last, unchanged ({countOf(a.pages)}).
          </>
        ) : (
          "You asked for the agreement at the end. No file is attached yet."
        )}
      </span>
      {!a && (
        <button className="btn-secondary !py-2 text-[13px]" disabled={busy} onClick={() => input.current?.click()}>
          {busy && <Spinner size={13} />} Attach the agreement
        </button>
      )}
      <button className="btn-ghost !py-2 text-[13px]" disabled={busy} onClick={() => void run(() => leaveAgreementOut(proposal.id), "The PDF goes out without the agreement.")}>
        Leave it out
      </button>
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        aria-label="Agreement file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void run(() => attachAgreement(proposal.id, f), "Added. It goes last, unchanged.");
        }}
      />
    </div>
  );
}
