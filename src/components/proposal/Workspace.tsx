"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Cloud, CloudOff, MessageSquare, Sparkles, TrendingUp } from "lucide-react";
import { useEngine, useAI } from "@/lib/client";
import { startRefresh, useRefresh, useUnfinishedRefresh } from "@/lib/composer/refresh";
import { useProposal } from "@/lib/useProposal";
import { Badge, EmptyState, Page, PageHeader, Spinner } from "@/components/ui";
import { approvalState, STATUS_LABEL, STATUS_TONE } from "@/lib/actions";
import { StepCustomer } from "./StepCustomer";
import { StepServices } from "./StepServices";
import { StepConditions } from "./StepConditions";
import { StepEquipment } from "./StepEquipment";
import { StepLabor } from "./StepLabor";
import { StepPricing } from "./StepPricing";
import { StepProfitability } from "./StepProfitability";
import { StepDocument } from "./StepDocument";
import { StepReview } from "./StepReview";
import { NegotiationSheet } from "@/components/negotiation/NegotiationSheet";
import { RefreshLine } from "@/components/negotiation/RefreshLine";
import type { Start } from "@/components/negotiation/useNegotiation";
import { Assistant } from "./Assistant";
import { LiveEstimateBar, LiveEstimatePanel } from "./LiveEstimate";
import { STEPS, type StepProps } from "./types";

// IDs are persisted and linked in existing quotes. Display order may change independently.
const ORDER = [0, 1, 2, 3, 4, 5, 8, 6, 7];
/** A saved or linked step that exists, or null. */
const known = (v: unknown): number | null => (v != null && v !== "" && ORDER.includes(Number(v)) ? Number(v) : null);

export function Workspace() {
  const AI = useAI().name;
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const { proposal, missing, update, replace, adopt, flush, pricing, saveState } = useProposal(id);
  const [step, setStep] = useState(() => known(params.get("step")) ?? -1);
  const [programIdx, setProgramIdx] = useState(0);
  const [assistant, setAssistant] = useState(false);
  const [talking, setTalking] = useState<{ start?: Start } | null>(null);
  // The comparison works on the saved quote, so an edit still on its way to storage goes first.
  const negotiate = (start?: Start) => void flush().then(() => setTalking({ start }));
  const commit: StepProps["commit"] = async (run) => {
    await flush();
    const next = await run();
    adopt(next);
    return next;
  };
  // Claude goes over the wording after a negotiated change, also while this screen is used.
  const engine = useEngine();
  const refreshed = useRefresh(proposal?.id);
  const rewriting = refreshed?.state === "running";
  useUnfinishedRefresh(proposal?.id, engine.ready, { before: flush, onStored: adopt });
  const pos = ORDER.indexOf(step);
  const dir = useRef<"next" | "prev">("next");
  // A checkmark pops in briefly each time an edit finishes saving.
  const [savedTick, setSavedTick] = useState(0);
  const [justSaved, setJustSaved] = useState(false);
  const lastSave = useRef(saveState);
  useEffect(() => {
    if (lastSave.current === "saving" && saveState === "saved") {
      setSavedTick((n) => n + 1);
      setJustSaved(true);
      const t = setTimeout(() => setJustSaved(false), 1400);
      lastSave.current = saveState;
      return () => clearTimeout(t);
    }
    lastSave.current = saveState;
  }, [saveState]);

  useEffect(() => {
    if (proposal && step < 0) setStep(known(proposal.wizardStep) ?? 0);
  }, [proposal, step]);

  useEffect(() => {
    document.querySelector(".step-on")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [step, !!proposal]);

  const goStep = (n: number) => {
    const s = Math.max(0, Math.min(STEPS.length - 1, n));
    dir.current = ORDER.indexOf(s) < pos ? "prev" : "next";
    setStep(s);
    update((d) => void (d.wizardStep = s));
    const u = new URL(window.location.href);
    u.searchParams.set("step", String(s));
    router.replace(`/proposal${u.search}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (!id || missing)
    return (
      <>
        <PageHeader title="Proposal" back="/library" />
        <Page>
          <EmptyState title="Proposal not found" body="It may have been deleted or exists on another device." />
        </Page>
      </>
    );
  if (!proposal || step < 0)
    return (
      <div className="flex min-h-[60dvh] items-center justify-center">
        <Spinner size={22} />
      </div>
    );

  const pi = Math.min(programIdx, proposal.programs.length - 1);
  const props: StepProps = { proposal, update, replace, pricing, programIdx: pi, setProgramIdx, goStep, negotiate, commit };
  const r = pricing[pi];
  const showEstimate = step >= 1 && step <= 5;
  const View = [StepCustomer, StepServices, StepConditions, StepEquipment, StepLabor, StepPricing, StepDocument, StepReview, StepProfitability][step];

  return (
    <>
      <PageHeader
        vtTarget
        back="/library"
        eyebrow={
          <span className="flex items-center gap-2">
            {["approved", "sent"].includes(proposal.status) && approvalState(proposal) === "superseded" ? <Badge tone="warn">Needs new approval</Badge> : <Badge tone={STATUS_TONE[proposal.status]}>{STATUS_LABEL[proposal.status]}</Badge>}
            <span className="flex items-center gap-1 normal-case tracking-normal">
              {rewriting || saveState === "saving" ? <Spinner size={11} /> : saveState === "error" ? <CloudOff size={12} className="text-red" /> : justSaved ? <Check key={savedTick} size={12} className="save-pop text-ok" /> : <Cloud size={12} />}
              {rewriting ? `${AI} is updating the wording` : saveState === "saving" ? "Saving" : saveState === "error" ? "Not saved" : "Saved on this device"}
            </span>
          </span>
        }
        title={proposal.customer.name || proposal.property.name || proposal.title}
        actions={
          <>
            <Link href={`/compose?id=${proposal.id}`} className="btn-secondary btn-sm" aria-label="Open in the proposal engine chat">
              <MessageSquare size={15} className="text-red" /> <span className="hidden sm:inline">Chat</span>
            </Link>
            <button className="btn-secondary btn-sm" onClick={() => setAssistant(true)} aria-label={`Ask ${AI}`}>
              <Sparkles size={15} className="text-red" /> <span className="hidden sm:inline">Ask {AI}</span>
            </button>
          </>
        }
      >
        <nav className="scrollbar-none px-safe mx-auto flex max-w-6xl gap-1 overflow-x-auto pb-2.5" aria-label="Proposal steps">
          {ORDER.map((i, index) => (
            <button key={i} aria-current={i === step ? "step" : undefined} onClick={() => goStep(i)} className={clsx("flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition", i === step ? "step-on bg-red text-white" : index < pos ? "text-ink2 hover:bg-surface2" : "text-ink3 hover:bg-surface2")}>
              <span className={clsx("flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px]", i === step ? "bg-white/25" : "bg-surface3")}>{index < pos ? <Check size={11} /> : index + 1}</span>
              {STEPS[i]}
            </button>
          ))}
        </nav>
      </PageHeader>
      <Page className={showEstimate ? "!pb-56 lg:!pb-16" : ""}>
        <div className={clsx(showEstimate && "lg:grid lg:grid-cols-[1fr_320px] lg:gap-6")}>
          <div key={step} className={clsx("min-w-0", dir.current === "prev" ? "step-prev" : "step-next")}>
            {refreshed?.state === "failed" && !talking && (
              <div className="card card-pad mb-4">
                <RefreshLine r={refreshed} engine={engine} onRun={() => void startRefresh(proposal.id, { before: flush, onStored: adopt })} />
              </div>
            )}
            <View {...props} />
            <div className="mt-8 flex justify-between gap-3">
              <button className="btn-secondary" disabled={step === 0} onClick={() => goStep(ORDER[pos - 1])}>
                <ChevronLeft size={18} /> {STEPS[ORDER[pos - 1]] ?? "Back"}
              </button>
              {pos < ORDER.length - 1 && (
                <button className="btn-primary" onClick={() => goStep(ORDER[pos + 1])}>
                  {STEPS[ORDER[pos + 1]]} <ChevronRight size={18} />
                </button>
              )}
            </div>
          </div>
          {showEstimate && r && (
            <aside className="hidden lg:block">
              <div className="card card-pad sticky top-[132px]">
                <LiveEstimatePanel r={r} program={proposal.programs[pi]} />
                <button className="btn-secondary btn-sm mt-3 w-full" onClick={() => goStep(8)}>
                  <TrendingUp size={15} /> Check profit
                </button>
              </div>
            </aside>
          )}
        </div>
      </Page>
      {showEstimate && r && <LiveEstimateBar r={r} program={proposal.programs[pi]} onProfit={() => goStep(8)} />}
      <Assistant open={assistant} onClose={() => setAssistant(false)} {...props} />
      {talking && (
        <NegotiationSheet
          proposal={proposal}
          start={talking.start}
          onClose={() => setTalking(null)}
          onStored={adopt}
          onWorksheet={
            step === 8
              ? undefined
              : () => {
                  setTalking(null);
                  goStep(8);
                }
          }
          onBeforeStore={flush}
        />
      )}
    </>
  );
}
