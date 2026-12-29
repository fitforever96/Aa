"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowUp, Check, ChevronDown, FileText, Image as ImageIcon, Mic, Paperclip, PencilLine, Square, SquarePen, X } from "lucide-react";
import { BuildSequence, type BuildChip } from "@/components/BuildSequence";
import { briefChips, composeLog } from "@/components/buildSequenceData";
import { CompareSheet } from "@/components/chat/CompareSheet";
import { DocPanel } from "@/components/chat/DocPanel";
import { ClaudeStatus } from "@/components/ClaudeStatus";
import { GetReady } from "@/components/GetReady";
import { MemoryStatus } from "@/components/MemoryStatus";
import { useMasterMemory } from "@/lib/memory";
import { EngineMenu, engineWord } from "@/components/chat/EngineMenu";
import { FaultCard } from "@/components/chat/FaultCard";
import { NegotiationSheet } from "@/components/negotiation/NegotiationSheet";
import { RefreshLine } from "@/components/negotiation/RefreshLine";
import type { Start } from "@/components/negotiation/useNegotiation";
import { ProfitSheet } from "@/components/profit/ProfitSheet";
import { movesFromFinding } from "@/lib/negotiation/moves";
import { AssistantCard, AssistantShell, refreshSteps, stepsFor, WorkingCard, type Working } from "@/components/chat/Reply";
import { UnderstoodCard } from "@/components/chat/UnderstoodCard";
import { useKeyboardInset } from "@/components/dialog";
import { pickLength } from "@/components/LengthPicker";
import { Card, PageHeader, Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { getRecognition, type Rec } from "@/components/VoiceInput";
import { db, restoreVersion, saveProposal } from "@/lib/db";
import { useEngine, type EngineState, useAI } from "@/lib/client";
import { fault } from "@/lib/ai/meta";
import { EXAMPLES } from "@/lib/examples";
import { LENGTH_REQUEST } from "@/lib/composer/length";
import { dropPending, findPending, keepPending, newPending, type PendingTurn } from "@/lib/composer/pending";
import { startRefresh, stopRefresh, useRefresh, useUnfinishedRefresh } from "@/lib/composer/refresh";
import { composeTurn, prepareAttachment, TurnError, wantsLookup, type ComposeStep, type PreparedAttachment } from "@/lib/composer/run";
import { playBuildDone, playBuildStart, playBuildStep, prepareBuildSounds, unlockBuildSounds } from "@/lib/chime";
import { LENGTH_OPTIONS, lengthName } from "@/lib/pdf/condense";
import type { Finding } from "@/lib/quote/match";
import type { ChatTurn, DocLength, ProposalDocument } from "@/lib/types";

/** Same id the on-device AI uses for the governing proposal standard. */

export default function ComposePage() {
  return (
    <Suspense>
      <Composer />
    </Suspense>
  );
}

function Composer() {
  const AI = useAI().name;
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const engine = useEngine();

  const [localId, setLocalId] = useState<string | null>(null);
  const id = localId ?? params.get("id");
  // undefined while loading, null when there is no such proposal.
  const loaded = useLiveQuery(async () => (id ? ((await db().proposals.get(id)) ?? null) : null), [id]);
  const proposal = loaded ?? undefined;
  const { words: memoryWords } = useMasterMemory();

  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<PreparedAttachment[]>([]);
  const [answering, setAnswering] = useState<string | null>(null);
  const [working, setWorking] = useState<Working | null>(null);
  // A request that didn't finish: its words, files and finished work stay here until it succeeds or is dismissed.
  const [failed, setFailed] = useState<PendingTurn | null>(null);
  // Replies that arrive after this moment animate in.
  const [freshSince, setFreshSince] = useState<number | null>(null);
  const [chips, setChips] = useState<BuildChip[] | null>(null);
  const [log, setLog] = useState<Record<string, string[]>>({});
  const [buildDone, setBuildDone] = useState(false);
  const [lengthPick, setLengthPick] = useState<DocLength | null>(null);
  const [comparing, setComparing] = useState<ChatTurn | null>(null);
  const [panel, setPanel] = useState<{ kind: "profit" } | { kind: "negotiate"; start?: Start } | null>(null);
  // A picked length belongs to one proposal. Every new one starts with the pages its job needs.
  const lengths: LengthSet = proposal ? proposal.document.options : { length: lengthPick ?? "auto" };
  const length = lengths.length ?? "full";
  // After a negotiated change Claude goes over the wording by itself. It counts as one request like any other.
  const refreshed = useRefresh(proposal?.id);
  const rewriting = refreshed?.state === "running" ? refreshed : null;
  useUnfinishedRefresh(working ? undefined : proposal?.id, engine.ready);
  const busy = (!!working && !working.resolved) || !!rewriting;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abort = useRef<AbortController | null>(null);
  const sendRef = useRef<typeof send | null>(null);
  useEffect(() => prepareBuildSounds(), []);
  useWakeLock(busy);

  const rewritingSince = rewriting?.startedAt;
  useEffect(() => {
    if (rewritingSince) setFreshSince(rewritingSince - 1000);
  }, [rewritingSince]);

  const chat = useMemo(() => proposal?.chat ?? [], [proposal?.chat]);
  const lastAssistant = [...chat].reverse().find((t) => t.role === "assistant");

  // Keep the conversation scrolled to the newest message.
  useEffect(() => {
    if (!chat.length && !busy && !failed) return;
    const t = setTimeout(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }), 60);
    return () => clearTimeout(t);
  }, [chat.length, busy, failed]);

  // A request that was cut off by a reload comes back with its words and files.
  const looked = useRef<string | null>(null);
  useEffect(() => {
    if (params.get("q") || busy || looked.current === (id ?? "new")) return;
    looked.current = id ?? "new";
    void findPending(id ?? null).then((r) => {
      if (!r) return;
      if (r.done) {
        toast("Your last request had finished. Here is the result.", "ok");
        if (r.done !== id) router.replace(`/compose?id=${r.done}`);
      } else setFailed(r.turn);
    });
  }, [id, busy, params, router, toast]);

  const send = async (again?: PendingTurn, opts: { soundPlayed?: boolean; local?: boolean } = {}) => {
    if (busy) return;
    const typed = draft.trim();
    const request = again?.request ?? (answering && typed ? `Answering your question "${answering}": ${typed}` : typed || (files.length ? "Build the proposal from the attached files." : ""));
    if (!request) return;
    const attachments = again?.attachments ?? files;
    // The offline engine writes only when it was chosen: for this request, or by switching Require Claude off.
    const local = opts.local ?? (again?.local || !(engine.ready || engine.required));
    // The same turn id on a retry, so a request is never saved twice; finished work is reused, not bought again.
    const turn: PendingTurn = { ...newPending(proposal?.id ?? null, request, attachments, local), ...(again ? { turnId: again.turnId, resume: local === again.local ? again.resume : null } : {}) };
    const first = !proposal;
    if (!again) {
      setDraft("");
      setFiles([]);
      setAnswering(null);
    }
    if (!local && engine.blocked) {
      const stopped = { ...turn, fault: fault(engine.blocked, "", null, engine.ai.id) };
      setFailed(stopped);
      return void keepPending(stopped);
    }
    // Sounds must start inside the tap for iPhone to allow them later.
    if (first) {
      if (!opts.soundPlayed) playBuildStart();
    } else unlockBuildSounds();
    const steps = stepsFor(local ? null : AI, first, !local && !turn.resume && wantsLookup(request, first));
    setFailed(null);
    setWorking({ request, attachments, steps, step: "read", first, startedAt: Date.now() });
    setFreshSince(Date.now() - 1000);
    if (first) {
      setChips(briefChips(request));
      setLog(composeLog(request, !local, length, { attachments: attachments.length, memoryWords: local ? 0 : memoryWords }));
      setBuildDone(false);
    }
    const started = Date.now();
    // Each step stays on screen long enough to read, even when it finishes instantly.
    const minMs = first ? 1300 : 700;
    let chain = Promise.resolve();
    let last = 0;
    const known = new Set(steps.map((s) => s.key));
    const paced = (st: ComposeStep) => {
      if (!known.has(st)) return;
      chain = chain.then(async () => {
        if (last) await new Promise((r) => setTimeout(r, Math.max(0, minMs - (performance.now() - last))));
        last = performance.now();
        setWorking((w) => (w ? { ...w, step: st } : w));
      });
    };
    const stop = new AbortController();
    abort.current = stop;
    await keepPending(turn);
    try {
      const r = await composeTurn({ proposalId: proposal?.id ?? null, request, attachments, useAI: !local, length, turnId: turn.turnId, resume: turn.resume, signal: stop.signal, onStep: paced });
      await dropPending(turn.proposalId);
      await chain;
      await new Promise((res) => setTimeout(res, Math.max(0, minMs - (performance.now() - last))));
      if (first) {
        setLocalId(r.proposal.id);
        setLengthPick(null);
        router.replace(`/compose?id=${r.proposal.id}`);
        setWorking((w) => (w ? { ...w, resolved: true } : w));
        setBuildDone(true);
        playBuildDone();
      } else {
        setWorking(null);
        playBuildStep();
      }
    } catch (e) {
      const f = e instanceof TurnError ? e.fault : { ...fault("other"), message: e instanceof Error ? e.message : fault("other").message };
      if (!stop.signal.aborted) await chain;
      setWorking(null);
      setChips(null);
      if (stop.signal.aborted) {
        // Stopped on purpose: the words go back into the box.
        await dropPending(turn.proposalId);
        setDraft(request);
        setFiles(attachments);
        return toast(first ? "Stopped. Your request is back in the box." : "Stopped. The proposal is unchanged.", "info");
      }
      const kept = { ...turn, fault: f, resume: e instanceof TurnError ? e.resume : null, secs: Math.round((Date.now() - started) / 1000) };
      setFailed(kept);
      void keepPending(kept);
    } finally {
      if (abort.current === stop) abort.current = null;
    }
  };

  const dismiss = (toBox: boolean) => {
    if (!failed) return;
    if (toBox) {
      setDraft(failed.request);
      setFiles(failed.attachments);
      inputRef.current?.focus();
    }
    void dropPending(failed.proposalId);
    setFailed(null);
  };

  const finishBuild = useCallback(() => {
    setChips(null);
    setWorking(null);
    setBuildDone(false);
  }, []);

  // ?q= fills the box; go=1 sends it right away (from the dashboard command bar).
  const autoSent = useRef(false);
  useEffect(() => {
    if (autoSent.current || !engine.known) return;
    const q = params.get("q");
    if (!q) return;
    autoSent.current = true;
    if (params.get("go") === "1" && !params.get("id")) {
      router.replace("/compose");
      looked.current = "new";
      const now = newPending(null, q, [], !(engine.ready || engine.required));
      // The dashboard tap already played the start sound.
      void sendRef.current?.(now, { soundPlayed: true });
    } else setDraft(q);
  }, [engine, params, router]);
  sendRef.current = send;

  /** The same words on more or fewer pages, right away. */
  const refit = async (v: DocLength) => {
    if (!proposal || busy) return;
    const next = structuredClone(proposal);
    pickLength(next.document.options, v);
    await saveProposal(next);
  };
  const chooseLength = (v: DocLength) => {
    if (!proposal) return setLengthPick(v);
    // Claude writes and designs for the new length. Without a connection the pages are only fitted again.
    if (engine.ready && proposal.document.options.layout !== "classic") void send(newPending(proposal.id, LENGTH_REQUEST[v], [], false));
    else void refit(v);
  };

  const undo = async (t: ChatTurn) => {
    if (!t.beforeVersionId) return;
    try {
      await restoreVersion(t.beforeVersionId);
      setFreshSince(null);
      toast("Undone. The proposal is back to how it was before that request.", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't undo", "error");
    }
  };

  const newChat = () => {
    setLocalId(null);
    setFailed(null);
    setDraft("");
    setFiles([]);
    setFreshSince(null);
    looked.current = null;
    router.push("/compose");
  };

  // The connection came back: a request it dropped goes out again by itself, once. It keeps its turn id, so it can't be applied twice.
  const resent = useRef<string | null>(null);
  useEffect(() => {
    const dropped = !!failed?.fault && !failed.local && ["network", "offline"].includes(failed.fault.kind) && Date.now() - new Date(failed.at).getTime() < 15 * 60_000;
    if (!dropped || busy || engine.link !== "up" || resent.current === failed.turnId) return;
    const t = setTimeout(() => {
      resent.current = failed.turnId;
      void sendRef.current?.(failed);
    }, 1200);
    return () => clearTimeout(t);
  }, [failed, busy, engine.link]);

  /** Puts words into the box, with the cursor behind them. */
  const startMessage = (text: string) => {
    setDraft(text);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(text.length, text.length);
    });
  };
  const ask = (q: string) => {
    setAnswering(q);
    inputRef.current?.focus();
  };
  const negotiate = (f?: Finding, words?: string) => {
    if (!proposal) return;
    const moves = f ? movesFromFinding(proposal, f) : [];
    setPanel({ kind: "negotiate", start: moves.length ? { moves, message: f!.sentence } : words ? { message: words, source: "customer" } : undefined });
  };

  const title = proposal ? proposal.customer.name || proposal.property.name || proposal.title : "Proposal Engine";
  const showEmpty = !proposal && !busy && !failed && loaded !== undefined;
  const overlay = !!chips && !!working?.first;
  const isFresh = (t: ChatTurn) => freshSince != null && new Date(t.at).getTime() >= freshSince;

  return (
    <>
      {overlay && working && chips && <BuildSequence mode={working.steps.some((x) => x.key === "apply") ? "ai" : "offline"} steps={working.steps} current={working.step} done={buildDone} chips={chips} log={log} onFinished={finishBuild} onStop={() => abort.current?.abort()} />}
      <PageHeader
        vtTarget
        title={title}
        eyebrow={
          engine.ready || engine.required ? (
            <span className="flex flex-wrap items-center gap-x-3">
              <ClaudeStatus engine={engine} /> <MemoryStatus />
            </span>
          ) : (
            engineWord(engine)
          )
        }
        back="/"
        actions={
          <>
            {proposal && (
              <Link href={`/proposal?id=${proposal.id}&step=0`} className="btn-secondary !px-3 !py-2 text-[13px]" aria-label="Edit details">
                <PencilLine size={15} /> <span className="hidden sm:inline">Edit details</span>
              </Link>
            )}
            {(proposal || chat.length > 0) && (
              <button className="flex h-10 w-10 items-center justify-center rounded-full text-ink2 hover:bg-surface2 hover:text-ink" onClick={newChat} aria-label="New proposal">
                <SquarePen size={19} />
              </button>
            )}
          </>
        }
      />
      <ChatBody
        dock={
          <Dock
            inputRef={inputRef}
            draft={draft}
            setDraft={setDraft}
            files={files}
            setFiles={setFiles}
            answering={answering}
            clearAnswering={() => setAnswering(null)}
            busy={busy}
            engine={engine}
            length={lengths}
            onLength={chooseLength}
            onSend={() => void send()}
            onStop={() => (rewriting && proposal ? stopRefresh(proposal.id) : abort.current?.abort())}
            isNew={!proposal}
          />
        }
      >
        {showEmpty && <EmptyHero memoryWords={memoryWords} onPick={startMessage} />}
        {id && loaded === undefined && !busy && !failed && (
          <p role="status" className="msg-in mt-10 flex items-center justify-center gap-2.5 text-[14px] text-ink3" style={{ animationDelay: "300ms", animationFillMode: "both" }}>
            <Spinner size={15} /> Opening your proposal
          </p>
        )}

        {proposal && chat.length === 0 && !busy && (
          <AssistantShell label={AI.toUpperCase()}>
            <p className="text-[15px] leading-relaxed">
              Loaded <span className="font-semibold">{proposal.title}</span>. Tell me what to change: prices, frequency, findings, scope, tone or length. I’ll update the proposal and the PDF.
            </p>
          </AssistantShell>
        )}

        <div className="space-y-3">
          {chat.map((t) =>
            t.role === "user" ? (
              <UserBubble key={t.id} text={t.text} attachments={t.attachments ?? []} />
            ) : (
              <AssistantCard key={t.id} t={t} fresh={isFresh(t)} hold={overlay} latest={t.id === lastAssistant?.id && !busy} onAsk={ask} onUndo={() => void undo(t)} onCompare={() => setComparing(t)} onNegotiate={(words) => negotiate(undefined, words)} />
            ),
          )}
          {busy && working && <UserBubble text={working.request} attachments={working.attachments.map((a) => ({ name: a.name, kind: a.kind }))} previews={working.attachments.map((a) => a.preview)} />}
          {busy && working && !working.first && <WorkingCard working={working} onStop={() => abort.current?.abort()} />}
          {rewriting && <WorkingCard working={{ steps: refreshSteps(AI), step: rewriting.step, startedAt: rewriting.startedAt }} onStop={() => proposal && stopRefresh(proposal.id)} />}
          {refreshed?.state === "failed" && proposal && (
            <Card>
              <RefreshLine r={refreshed} engine={engine} onRun={() => void startRefresh(proposal.id)} />
            </Card>
          )}
          {failed?.fault && (
            <>
              <UserBubble text={failed.request} attachments={failed.attachments.map((a) => ({ name: a.name, kind: a.kind }))} previews={failed.attachments.map((a) => a.preview)} />
              <FaultCard turn={failed} engine={engine} existing={!!proposal} onRetry={() => void send(failed)} onEdit={() => dismiss(true)} onOffline={() => void send(failed, { local: true })} onDismiss={() => dismiss(false)} />
            </>
          )}
        </div>
        {proposal && (
          <div id="understood" className="scroll-mt-24">
            <UnderstoodCard proposal={proposal} busy={busy} onAnswer={ask} onSay={engine.ready || engine.required ? (text) => void send(newPending(proposal.id, text, [], false)) : undefined} />
          </div>
        )}
        {proposal && !busy && !failed?.fault && <GetReady className="mt-5" first="Almost ready" />}
        {proposal && (
          <DocPanel
            proposal={proposal}
            paused={busy}
            fresh={freshSince != null}
            engine={engine}
            onAnswer={() => document.getElementById("understood")?.scrollIntoView({ behavior: "smooth" })}
            onLength={(l) => void refit(l)}
            onProfit={() => setPanel({ kind: "profit" })}
            onNegotiate={negotiate}
            onSay={(text) => void send(newPending(proposal.id, text, [], false))}
            onDraft={startMessage}
          />
        )}
        {proposal && <CompareSheet proposal={proposal} turn={comparing} onClose={() => setComparing(null)} />}
        {proposal && panel?.kind === "profit" && <ProfitSheet proposal={proposal} onClose={() => setPanel(null)} onNegotiate={() => negotiate()} onQuote={() => router.push(`/proposal?id=${proposal.id}&step=5`)} />}
        {proposal && panel?.kind === "negotiate" && (
          <NegotiationSheet
            proposal={proposal}
            start={panel.start}
            onClose={() => setPanel(null)}
            onWorksheet={() => setPanel({ kind: "profit" })}
          />
        )}
      </ChatBody>
    </>
  );
}

// ─────────────────────────── Layout ───────────────────────────

/** Conversation column plus a dock that sits above the keyboard on iPhone. */
function ChatBody({ children, dock }: { children: React.ReactNode; dock: React.ReactNode }) {
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockH, setDockH] = useState(140);
  const inset = useKeyboardInset();
  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDockH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <main className="px-safe mx-auto max-w-3xl pt-4" style={{ paddingBottom: dockH + 24 }}>
        {children}
      </main>
      <div ref={dockRef} className="dock-fade fixed inset-x-0 bottom-0 z-40 lg:left-[232px]" style={inset ? { transform: `translateY(-${inset}px)` } : undefined}>
        {dock}
      </div>
    </>
  );
}

// ─────────────────────────── Empty state ───────────────────────────

function EmptyHero({ memoryWords, onPick }: { memoryWords: number; onPick: (t: string) => void }) {
  const AI = useAI().name;
  return (
    <div className="pt-1 sm:pt-4">
      <div className="flex flex-col items-center text-center">
        <EngineEmblem />
        <h2 className="hud-title mt-4 font-display text-[30px] font-bold uppercase leading-none tracking-tight">What do you need?</h2>
        <p className="mt-2 max-w-md text-[14px] leading-relaxed text-ink2">Describe the job in your own words, short or detailed. Add photos or files if you have them. You get a finished proposal, and then you tell {AI} what to change.</p>
      </div>
      <GetReady className="mt-5" />

      <div className="hud-section mt-6">Tap one to try it</div>
      <div className="stagger mt-2.5 grid gap-2 sm:grid-cols-2">
        {EXAMPLES.map((x) => (
          <button key={x.title} onClick={() => onPick(x.text)} className="card press p-3.5 text-left">
            <span className="block text-[14px] font-semibold">{x.title}</span>
            <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink3">{x.text}</span>
          </button>
        ))}
      </div>
      {memoryWords > 0 && (
        <p className="mt-4 flex items-center justify-center gap-1.5 text-[12.5px] text-ink3">
          <Check size={14} className="text-ok" /> Your master memory is loaded. {AI} uses it for every proposal.
        </p>
      )}
    </div>
  );
}

/** Small idle reactor: the same language as the build sequence, at rest. */
function EngineEmblem() {
  return (
    <div className="hud-in relative h-28 w-28">
      <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full overflow-visible">
        <g className="hud-r1" style={{ transformOrigin: "60px 60px" }}>
          <circle cx="60" cy="60" r="56" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="0.6" />
          {Array.from({ length: 36 }, (_, i) => {
            const a = (i / 36) * Math.PI * 2;
            const long = i % 3 === 0;
            return <line key={i} x1={60 + Math.cos(a) * (long ? 50 : 52.5)} y1={60 + Math.sin(a) * (long ? 50 : 52.5)} x2={60 + Math.cos(a) * 56} y2={60 + Math.sin(a) * 56} stroke={long ? "rgba(255,51,85,0.75)" : "rgba(255,255,255,0.22)"} strokeWidth={long ? 1 : 0.5} />;
          })}
        </g>
        <g className="hud-r2" style={{ transformOrigin: "60px 60px" }}>
          <circle cx="60" cy="60" r="42" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1" strokeDasharray="26 8 3 8" />
        </g>
        <g className="hud-r4" style={{ transformOrigin: "60px 60px" }}>
          <circle cx="60" cy="60" r="33" fill="none" stroke="#E4002B" strokeWidth="2" strokeLinecap="round" strokeDasharray="14 38" />
        </g>
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="engine-core h-9 w-9 rounded-full bg-red" />
      </div>
    </div>
  );
}

// ─────────────────────────── Messages ───────────────────────────

function UserBubble({ text, attachments, previews }: { text: string; attachments: { name: string; kind: "image" | "pdf" | "text" }[]; previews?: (string | undefined)[] }) {
  return (
    <div className="msg-user flex justify-end">
      <div className="max-w-[86%]">
        {attachments.length > 0 && (
          <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
            {attachments.map((a, i) =>
              previews?.[i] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={a.name + i} src={previews[i]} alt={a.name} className="h-16 w-16 rounded-xl border border-white/10 object-cover" />
              ) : (
                <span key={a.name + i} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-surface2 px-2 py-1 text-[12px] text-ink2">
                  {a.kind === "image" ? <ImageIcon size={13} /> : <FileText size={13} />}
                  <span className="max-w-[160px] truncate">{a.name}</span>
                </span>
              ),
            )}
          </div>
        )}
        <div className="whitespace-pre-wrap rounded-[20px] rounded-br-md bg-red/90 px-4 py-2.5 text-[15px] leading-relaxed text-white shadow-lg shadow-red/10">{text}</div>
      </div>
    </div>
  );
}

// ─────────────────────────── Dock ───────────────────────────

function Dock(props: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  draft: string;
  setDraft: (v: string | ((s: string) => string)) => void;
  files: PreparedAttachment[];
  setFiles: (f: PreparedAttachment[] | ((f: PreparedAttachment[]) => PreparedAttachment[])) => void;
  answering: string | null;
  clearAnswering: () => void;
  busy: boolean;
  engine: EngineState;
  length: LengthSet;
  onLength: (v: DocLength) => void;
  onSend: () => void;
  onStop: () => void;
  isNew: boolean;
}) {
  const AI = useAI().name;
  const { inputRef, draft, setDraft, files, setFiles, answering, busy, engine } = props;
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [attaching, setAttaching] = useState(false);
  const [listening, setListening] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const rec = useRef<Rec | null>(null);
  useEffect(() => setMicOk(!!getRecognition()), []);

  // The box grows with the text, up to about a third of the screen.
  const placeholder = busy ? "Working…" : props.isNew ? "Describe the proposal…" : "Ask for a change…";
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, Math.round(window.innerHeight * 0.34))}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [draft, placeholder, inputRef]);

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setAttaching(true);
    for (const f of Array.from(list).slice(0, Math.max(0, 12 - files.length))) {
      try {
        const a = await prepareAttachment(f);
        setFiles((x) => [...x, a]);
        if (!engine.ready && !engine.required && a.kind !== "text") toast(`${AI} isn’t connected, so photos and PDFs are saved with the proposal but not read.`, "info");
      } catch (e) {
        toast(e instanceof Error ? e.message : `Couldn't read ${f.name}`, "error");
      }
    }
    setAttaching(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const toggleMic = () => {
    if (listening) return rec.current?.stop();
    const R = getRecognition();
    if (!R) return;
    const r = new R();
    r.continuous = true;
    r.interimResults = true;
    r.lang = "en-US";
    const base = draft ? `${draft.trimEnd()} ` : "";
    r.onresult = (e) => {
      let said = "";
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      setDraft((base + said).replace(/\s+/g, " "));
    };
    r.onerror = (e) => {
      setListening(false);
      toast(e.error === "not-allowed" ? "Microphone permission was denied. Use the keyboard dictation key instead." : `Dictation stopped (${e.error}).`, "warn");
    };
    r.onend = () => setListening(false);
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      toast("Couldn't start dictation.", "error");
    }
  };

  const canSend = !busy && !attaching && (draft.trim().length > 0 || files.length > 0);
  const send = () => {
    if (!canSend) return;
    if (listening) rec.current?.stop();
    props.onSend();
  };

  return (
    <div className="pb-safe mx-auto max-w-3xl px-3 pt-6">
      {answering && (
        <div className="msg-in mb-2 flex items-start gap-2 rounded-xl border border-red/30 bg-red/[0.07] px-3 py-2 text-[12.5px] leading-snug">
          <span className="hud-mono shrink-0 text-[10px] uppercase text-red">Answering</span>
          <span className="min-w-0 flex-1 text-ink2">{answering}</span>
          <button onClick={props.clearAnswering} className="text-ink3 hover:text-ink" aria-label="Cancel answer">
            <X size={15} />
          </button>
        </div>
      )}
      {(files.length > 0 || attaching) && (
        <div className="mb-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {files.map((f, i) => (
            <span key={f.name + i} className="msg-in relative flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-surface2 py-1 pl-1 pr-7 text-[12px] text-ink2">
              {f.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.preview} alt="" className="h-8 w-8 rounded-lg object-cover" />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface3 text-ink3">
                  <FileText size={15} />
                </span>
              )}
              <span className="max-w-[130px] truncate">{f.name}</span>
              <button className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-ink3 hover:text-ink" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>
                <X size={14} />
              </button>
            </span>
          ))}
          {attaching && (
            <span className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 px-3 text-[12px] text-ink3">
              <Spinner size={12} /> Reading
            </span>
          )}
        </div>
      )}
      <div className={clsx("dock-panel flex items-end gap-1 rounded-[24px] border border-white/10 bg-surface/95 p-1.5 backdrop-blur-xl", busy && "dock-busy")}>
        <input ref={fileRef} type="file" multiple hidden accept="image/*,application/pdf,.pdf,.docx,.txt,.md,.csv" onChange={(e) => void addFiles(e.target.files)} />
        <button className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink2 transition hover:bg-surface2 hover:text-ink" onClick={() => fileRef.current?.click()} aria-label="Attach photos or files" disabled={busy}>
          <Paperclip size={19} />
        </button>
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={placeholder}
          className="max-h-[34vh] min-h-[40px] flex-1 resize-none bg-transparent px-1.5 py-2.5 text-[16px] leading-[1.35] text-ink outline-none placeholder:text-ink3"
          aria-label="Message the proposal engine"
        />
        {micOk && (
          <button className={clsx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition", listening ? "mic-live bg-red/15 text-red" : "text-ink2 hover:bg-surface2 hover:text-ink")} onClick={toggleMic} aria-label={listening ? "Stop dictation" : "Dictate"} disabled={busy}>
            {listening ? <Square size={15} fill="currentColor" /> : <Mic size={19} />}
          </button>
        )}
        {busy ? (
          <button className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface3 text-ink transition hover:bg-surface2" onClick={props.onStop} aria-label="Stop">
            <Square size={13} fill="currentColor" />
          </button>
        ) : (
          <button data-silent className={clsx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition duration-300", canSend ? "send-ready bg-red text-white" : "bg-surface3 text-ink3")} onClick={send} disabled={!canSend} aria-label="Send">
            <ArrowUp size={20} strokeWidth={2.4} />
          </button>
        )}
      </div>
      <div className="mt-1.5 flex items-center gap-2 px-2 pb-2">
        <LengthMenu value={props.length} onChange={props.onLength} disabled={busy} />
        {listening && <span className="hud-mono truncate text-[10px] uppercase text-red">Listening…</span>}
        <EngineMenu engine={engine} disabled={busy} />
      </div>
    </div>
  );
}

/** Compact length control for the dock: a HUD menu that opens upward. */
type LengthSet = Pick<ProposalDocument["options"], "length" | "pages">;
function LengthMenu({ value, onChange, disabled }: { value: LengthSet; onChange: (v: DocLength) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);
  const on = value.pages ? null : (value.length ?? "full");
  return (
    <div ref={ref} className="relative">
      <button className="hud-mono flex min-h-[32px] items-center gap-1.5 rounded-md border border-white/10 px-2 py-1 text-[10px] uppercase text-ink2 transition hover:border-white/20" onClick={() => setOpen(!open)} disabled={disabled} aria-haspopup="menu" aria-expanded={open}>
        <span className="text-ink3">Length</span>
        <span className="font-semibold text-ink">{lengthName(value)}</span>
        <ChevronDown size={11} className={clsx("text-ink3 transition-transform duration-300", open && "rotate-180")} />
      </button>
      {open && (
        <div role="menu" className="menu-up absolute bottom-full left-0 mb-2 w-56 overflow-hidden rounded-xl border border-white/10 bg-surface/95 p-1 shadow-2xl backdrop-blur-xl">
          {LENGTH_OPTIONS.map((o) => (
            <button
              key={o.value}
              role="menuitemradio"
              aria-checked={o.value === on}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
              className={clsx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition", o.value === on ? "bg-red/[0.12]" : "hover:bg-surface2")}
            >
              <span className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", o.value === on ? "bg-red shadow-[0_0_6px_rgba(228,0,43,0.9)]" : "bg-white/20")} />
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold">{o.label}</span>
                <span className="block text-[11.5px] leading-snug text-ink3">{o.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Keeps the screen on while Claude writes: iPhone drops the connection when the screen locks. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    let lock: Sentinel | null = null;
    let done = false;
    const take = () =>
      nav.wakeLock
        ?.request("screen")
        .then((l) => (done ? void l.release() : (lock = l)))
        .catch(() => {});
    void take();
    // The lock is released when the page is hidden; take it again on return.
    const onVis = () => document.visibilityState === "visible" && void take();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
