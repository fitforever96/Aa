"use client";

import { onDesktop } from "@/lib/desktop/scope";
import { openedProposal } from "@/lib/desktop/workspace";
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
import { ProposalTop } from "@/components/desktop/ProposalTop";
import { nameOf } from "@/components/desktop/Frame";
import { useDesktopLook } from "@/components/desktop/useDesktopLook";
import type { DesktopSurface } from "@/components/desktop/eligibility";
import { useFrame } from "@/lib/desktop/view";
import { openQuestion } from "@/lib/quote/understood";
import { useCustomerPdf } from "@/lib/useCustomerPdf";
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
  const [talking, setTalking] = useState<{ start?: Start } | null>(() => (params.get("view") === "negotiate" ? {} : null));
  const [handoff, setHandoff] = useState<StepProps["handoff"]>(() => (params.get("view") === "handoff" ? "sheet" : null));
  // On a computer, four views of a proposal have the desktop look. Everything else here keeps the one it has.
  const wide = useDesktopLook("review");
  const at: DesktopSurface | null = talking ? "negotiate" : step === 7 ? (handoff ? "handoff" : "review") : step === 8 ? "profit" : null;
  const desk = wide ? at : null;
  // Made once for all four. In the other look the review makes its own.
  const doc = useCustomerPdf(wide && step === 7 ? proposal : null, { width: 1240 });
  // The comparison works on the saved quote, so an edit still on its way to storage goes first.
  const negotiate = (start?: Start) => (wide ? show("negotiate", { start }) : void flush().then(() => setTalking({ start })));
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

  /** Desktop: each view of the proposal is a page with its own address, so Back, Forward and a refresh work. */
  const address = (s: number, view: DesktopSurface | null, push = true) => {
    const u = new URL(window.location.href);
    u.searchParams.set("step", String(s));
    if (view === "negotiate" || view === "handoff") u.searchParams.set("view", view);
    else u.searchParams.delete("view");
    if (u.href !== window.location.href) window.history[push ? "pushState" : "replaceState"](null, "", u);
  };
  const show = (to: DesktopSurface | null, more: { start?: Start; sale?: boolean } = {}) =>
    void flush().then(() => {
      // A negotiation goes back to the step it was opened on.
      const s = to === "profit" ? 8 : to === "review" || to === "handoff" ? 7 : step;
      setTalking(to === "negotiate" ? { start: more.start } : null);
      setHandoff(to === "handoff" ? (more.sale ? "sale" : "sheet") : null);
      if (s !== step) {
        dir.current = ORDER.indexOf(s) < pos ? "prev" : "next";
        setStep(s);
        update((d) => void (d.wizardStep = s));
      }
      address(s, to);
      window.scrollTo({ top: 0 });
    });
  // Back and Forward change the address first. The view follows.
  const [urlStep, urlView] = [known(params.get("step")), params.get("view")];
  const followed = useRef(`${urlStep}|${urlView}`);
  useEffect(() => {
    const now = `${urlStep}|${urlView}`;
    if (followed.current === now) return;
    followed.current = now;
    if (!wide || urlStep == null) return;
    setStep(urlStep);
    setTalking((t) => (urlView === "negotiate" ? (t ?? {}) : null));
    setHandoff((h) => (urlView === "handoff" ? (h ?? "sheet") : null));
  }, [wide, urlStep, urlView]);
  // A window that is made wider or narrower keeps what is open, and the address says so.
  useEffect(() => {
    if (step >= 0 && (at === "negotiate" || at === "handoff")) address(step, wide ? at : null, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide]);
  // A proposal opened without a step gets the one it shows, so Back finds its way to it.
  const opened = !!proposal && step >= 0;
  useEffect(() => {
    if (wide && opened && urlStep == null) address(step, at, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide, opened, urlStep]);
  // Opening a proposal makes it the one the navigation and the dashboard lead to, in this tab.
  useEffect(() => {
    if (proposal?.id && onDesktop()) openedProposal(proposal.id);
  }, [proposal?.id]);
  useFrame(!id || missing ? null : proposal || at ? at : undefined, wide && proposal ? { id: proposal.id, name: nameOf(proposal), negotiable: !openQuestion(proposal)?.blocking } : null, show);

  const goStep = (n: number) => {
    const s = Math.max(0, Math.min(STEPS.length - 1, n));
    // Leaving a desktop view adds a page to go back to.
    if (desk) {
      if (s === 7 || s === 8) return show(s === 7 ? "review" : "profit");
      setTalking(null);
      setHandoff(null);
      setStep(s);
      update((d) => void (d.wizardStep = s));
      address(s, null);
      return window.scrollTo({ top: 0 });
    }
    dir.current = ORDER.indexOf(s) < pos ? "prev" : "next";
    setStep(s);
    update((d) => void (d.wizardStep = s));
    const u = new URL(window.location.href);
    u.searchParams.set("step", String(s));
    u.searchParams.delete("view");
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
  const props: StepProps = { proposal, update, replace, pricing, programIdx: pi, setProgramIdx, goStep, negotiate, commit, handoff, setHandoff: wide ? (v) => show(v ? "handoff" : "review", { sale: v === "sale" }) : setHandoff, desk: desk ? doc : null };
  const r = pricing[pi];
  const showEstimate = step >= 1 && step <= 5;
  const View = [StepCustomer, StepServices, StepConditions, StepEquipment, StepLabor, StepPricing, StepDocument, StepReview, StepProfitability][step];

  const saved = rewriting ? `${AI} is updating the wording` : saveState === "saving" ? "Saving" : saveState === "error" ? "Not saved" : "Saved on this device";

  return (
    <>
      {desk ? (
        <ProposalTop p={proposal} at={desk} saving={rewriting || saveState === "saving" ? "busy" : saveState === "error" ? "failed" : "saved"} said={saved} AI={AI} onShow={show} onAsk={() => setAssistant(true)} steps={ORDER.map((id) => ({ id, label: STEPS[id] }))} step={step} onStep={goStep} />
      ) : (
        <PageHeader
          vtTarget
          back="/library"
          eyebrow={
            <span className="flex items-center gap-2">
              {["approved", "sent"].includes(proposal.status) && approvalState(proposal) === "superseded" ? <Badge tone="warn">Needs new approval</Badge> : <Badge tone={STATUS_TONE[proposal.status]}>{STATUS_LABEL[proposal.status]}</Badge>}
              <span className="flex items-center gap-1 normal-case tracking-normal">
                {rewriting || saveState === "saving" ? <Spinner size={11} /> : saveState === "error" ? <CloudOff size={12} className="text-red" /> : justSaved ? <Check key={savedTick} size={12} className="save-pop text-ok" /> : <Cloud size={12} />}
                {saved}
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
      )}
      <Page className={desk ? `psx-main${desk === "negotiate" ? " hidden" : ""}` : showEstimate ? "!pb-56 lg:!pb-16" : ""}>
        <div className={clsx(showEstimate && "lg:grid lg:grid-cols-[1fr_320px] lg:gap-6")}>
          <div key={step} className={clsx("min-w-0", dir.current === "prev" ? "step-prev" : "step-next")}>
            {refreshed?.state === "failed" && !talking && (
              <div className="card card-pad mb-4">
                <RefreshLine r={refreshed} engine={engine} onRun={() => void startRefresh(proposal.id, { before: flush, onStored: adopt })} />
              </div>
            )}
            <View {...props} />
            {desk !== "handoff" && (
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
            )}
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
      {showEstimate && r && !desk && <LiveEstimateBar r={r} program={proposal.programs[pi]} onProfit={() => goStep(8)} />}
      <Assistant open={assistant} onClose={() => setAssistant(false)} {...props} />
      {talking && (
        <NegotiationSheet
          proposal={proposal}
          start={talking.start}
          desk={desk === "negotiate"}
          back={step === 7 ? "Back to proposal" : `Back to ${STEPS[step]}`}
          onClose={() => (wide ? show(null) : setTalking(null))}
          onStored={adopt}
          onWorksheet={
            desk
              ? () => show("profit")
              : step === 8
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
