"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Layers, Scale, TrendingUp } from "lucide-react";
import { DocumentCard, DocumentStatus } from "@/components/DocumentCard";
import { ActionRow } from "@/components/ActionRow";
import { MatchCard } from "./MatchCard";
import { SectionsSheet } from "./SectionsSheet";
import type { EngineState } from "@/lib/client";
import { useCustomerPdf } from "@/lib/useCustomerPdf";
import { openQuestion } from "@/lib/quote/understood";
import type { Finding } from "@/lib/quote/match";
import type { DocLength, Proposal } from "@/lib/types";

/** The finished document under the conversation: pages, checks, and one way to send it. */
export function DocPanel({ proposal, paused, fresh, engine, onAnswer, onLength, onProfit, onNegotiate }: { proposal: Proposal; paused: boolean; fresh: boolean; engine: EngineState; onAnswer: () => void; onLength: (l: DocLength) => void; onProfit: () => void; onNegotiate: (f?: Finding) => void }) {
  const doc = useCustomerPdf(proposal, { paused });
  const [sections, setSections] = useState(false);
  const portrait = (proposal.document.options.layout ?? "story") === "story";
  const open = useMemo(() => openQuestion(proposal), [proposal]);

  return (
    <section className="mt-5" aria-label="Document">
      <div className="hud-section mb-2.5 flex items-center">
        <span>Document</span>
        <span className="ml-auto">
          <DocumentStatus proposal={proposal} doc={doc} />
        </span>
      </div>
      <DocumentCard proposal={proposal} doc={doc} fresh={fresh} onLength={onLength} />

      {doc.report && (
        <div className="mt-3">
          <MatchCard proposal={proposal} report={doc.report} checking={!doc.current && !doc.error} busy={paused} onAnswer={onAnswer} onModel={onNegotiate} />
        </div>
      )}

      <nav className="card divide-hair mt-3 overflow-hidden" aria-label="Next">
        <ActionRow icon={TrendingUp} label="Check profitability" onClick={onProfit} />
        {!open?.blocking && <ActionRow icon={Scale} label="Negotiate" onClick={() => onNegotiate()} />}
        {portrait && <ActionRow icon={Layers} label="Rewrite or lock a section" onClick={() => setSections(true)} />}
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
    </section>
  );
}
