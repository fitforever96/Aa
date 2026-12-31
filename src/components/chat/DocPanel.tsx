"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ClipboardCheck, Layers, PencilLine, Scale, TrendingUp } from "lucide-react";
import { DocumentCard, DocumentStatus } from "@/components/DocumentCard";
import { ActionRow } from "@/components/ActionRow";
import { MatchCard } from "./MatchCard";
import { SectionsSheet } from "./SectionsSheet";
import { ReviewStatus } from "@/components/desktop/ReviewStatus";
import { useDesktopLook } from "@/components/desktop/useDesktopLook";
import { readinessOf } from "@/lib/desktop/readiness";
import type { EngineState } from "@/lib/client";
import { suggestions } from "@/lib/composer/suggest";
import { useCustomerPdf, type CustomerPdf } from "@/lib/useCustomerPdf";
import { openQuestion } from "@/lib/quote/understood";
import type { Finding } from "@/lib/quote/match";
import type { DocLength, Proposal } from "@/lib/types";

/** The finished document under the conversation: pages, checks, and one way to send it. */
export function DocPanel({
  proposal,
  paused,
  fresh,
  engine,
  onAnswer,
  onLength,
  onProfit,
  onNegotiate,
  onSay,
  onDraft,
}: {
  proposal: Proposal;
  paused: boolean;
  fresh: boolean;
  engine: EngineState;
  onAnswer: () => void;
  onLength: (l: DocLength) => void;
  onProfit: () => void;
  onNegotiate: (f?: Finding) => void;
  /** Sends a message as if the rep had typed it. */
  onSay: (text: string) => void;
  /** Starts a message for the rep to finish. */
  onDraft: (text: string) => void;
}) {
  const doc = useCustomerPdf(proposal, { paused });
  const [sections, setSections] = useState(false);
  const written = proposal.document.options.layout !== "classic";
  const open = useMemo(() => openQuestion(proposal), [proposal]);
  // On a wide desktop window the chat has the same status as the review, in the same words.
  const desk = useDesktopLook("pages");

  return (
    <section className="mt-5" aria-label="Document">
      <div className="hud-section mb-2.5 flex items-center">
        <span>Document</span>
        <span className="ml-auto">
          <DocumentStatus proposal={proposal} doc={doc} plain={desk} />
        </span>
      </div>
      <DocumentCard proposal={proposal} doc={doc} fresh={fresh} onLength={onLength} elsewhere={desk} />

      {desk && <ChatStatus p={proposal} doc={doc} held={paused} onAnswer={onAnswer} onModel={onNegotiate} />}
      {!desk && doc.report && (
        <div className="mt-3">
          <MatchCard proposal={proposal} report={doc.report} checking={!doc.current && !doc.error} busy={paused} onAnswer={onAnswer} onModel={onNegotiate} />
        </div>
      )}

      <nav className="card divide-hair mt-3 overflow-hidden" aria-label="Next">
        <ActionRow icon={TrendingUp} label="Check profitability" onClick={onProfit} />
        {!open?.blocking && <ActionRow icon={Scale} label="Negotiate" onClick={() => onNegotiate()} />}
        {written && <ActionRow icon={Layers} label="Rewrite or lock a section" onClick={() => setSections(true)} />}
        <ActionRow icon={PencilLine} label="Edit details" href={`/proposal?id=${proposal.id}&step=0`} />
        <ActionRow icon={ClipboardCheck} label="Review and approve" href={`/proposal?id=${proposal.id}&step=7`} />
      </nav>
      {(engine.ready || engine.required) && !paused && !open && (
        <div className="mt-5" role="group" aria-label="Ideas for a change">
          <div className="hud-section mb-2.5">Ask for a change, or tap one</div>
          <div className="flex flex-wrap gap-2">
            {suggestions(proposal, doc.pdf?.qa.pageCount ?? 1).map((x) => (
              <button key={x.label} className="chip min-h-[40px]" onClick={() => (x.open ? onDraft(x.say) : onSay(x.say))}>
                {x.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <SectionsSheet proposal={proposal} open={sections} onClose={() => setSections(false)} engine={engine} />
    </section>
  );
}

/** Can it go out? The answer, what is in the way and how to fix it, exactly as Proposal review gives it. */
function ChatStatus({ p, doc, held, onAnswer, onModel }: { p: Proposal; doc: CustomerPdf; held: boolean; onAnswer: () => void; onModel: (f: Finding) => void }) {
  const router = useRouter();
  const { current, error, report, checks, blocking, pdf } = doc;
  const ready = useMemo(() => readinessOf({ current, error, report, checks, blocking, pages: pdf?.qa.pageCount }), [current, error, report, checks, blocking, pdf]);
  const own = useMemo(() => checks.filter((c) => !c.id.startsWith("terms_")), [checks]);
  return (
    <div data-psx-desktop="pages" className="mt-3">
      <section className="psx-box psx-pad" aria-label="Quality review">
        <ReviewStatus p={p} ready={ready} report={report} checks={own} held={held} commit={(run) => run()} onGo={(step) => router.push(`/proposal?id=${p.id}&step=${step}`)} onAnswer={onAnswer} onModel={onModel} onRetry={doc.render} />
      </section>
    </div>
  );
}
