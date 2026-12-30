"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { Building2, Bug, Camera, SquarePen, Trash2 } from "lucide-react";
import { ClaudeStatus } from "@/components/ClaudeStatus";
import { GetReady } from "@/components/GetReady";
import { ChatBody, UserBubble } from "@/components/chat/ChatBody";
import { FaultCard } from "@/components/chat/FaultCard";
import { MessageBox } from "@/components/chat/MessageBox";
import { useResend, useWakeLock } from "@/components/chat/keepGoing";
import { WorkingCard } from "@/components/chat/Reply";
import { Answer } from "@/components/intel/Answer";
import { NewsList, useNews } from "@/components/intel/NewsList";
import { keep, useHost } from "@/components/desktop/keep";
import { DeskResearch, Wording } from "@/components/desktop/Research";
import { nameOf, TopBar } from "@/components/desktop/Frame";
import { useDesktopLook } from "@/components/desktop/useDesktopLook";
import { db } from "@/lib/db";
import { useFrame } from "@/lib/desktop/view";
import { openQuestion } from "@/lib/quote/understood";
import { searching, type Step } from "@/components/intel/steps";
import { useToast } from "@/components/shell/Toast";
import { PageHeader, SectionTitle, Spinner } from "@/components/ui";
import { fault, type Fault } from "@/lib/ai/meta";
import { playBuildStep, unlockBuildSounds } from "@/lib/chime";
import { AIError, relTime, useAI, useEngine, useSettings } from "@/lib/client";
import type { PendingTurn } from "@/lib/composer/pending";
import type { PreparedAttachment } from "@/lib/composer/run";
import { addQuestion, answerLast, deleteTalk, getTalk, listTalks, takeBack, type Talk } from "@/lib/intel/talks";

const PHOTO_ONLY = "What is in this photo, and what should I check on site?";
const FILE_ONLY = "What in this file matters for pest management?";
const STARTS = [
  { icon: Bug, title: "Ask about a pest", text: "Small flies around the floor drains of a restaurant kitchen: what causes them, and what fixes it?" },
  { icon: Camera, title: "Identify from a photo", text: "Add a photo. You get what it most likely is, how sure that is, and what to check." },
  { icon: Building2, title: "Research a customer", text: "Type a company name. You get what matters for the first visit, and can start a proposal from it." },
];
const CUSTOMER = "Research this customer before my first visit: ";

export default function IntelPage() {
  return (
    <Suspense>
      <Intel />
    </Suspense>
  );
}

function Intel() {
  const AI = useAI().name;
  const engine = useEngine();
  const settings = useSettings();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();

  const [localId, setLocalId] = useState<string | null>(null);
  const id = localId ?? params.get("id");
  // undefined while loading, null when there is no such conversation.
  const loaded = useLiveQuery(async () => (id ? ((await getTalk(id)) ?? null) : null), [id]);
  const talk = loaded?.id === id ? (loaded ?? null) : null;
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<PreparedAttachment[]>([]);
  const [working, setWorking] = useState<(Step & { turnId: string }) | null>(null);
  const [problem, setProblem] = useState<{ turnId: string; fault: Fault; at: string; secs: number } | null>(null);
  // Answers that arrive after this moment animate in.
  const [freshSince, setFreshSince] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const busy = !!working;
  const web = settings?.ai.researchEnabled !== false;
  useWakeLock(busy);
  useEffect(() => () => abort.current?.abort(), []);
  // The desktop look puts the notes of one proposal next to the question. They are shown here and sent nowhere.
  const desk = useDesktopLook("research");
  const proposals = useLiveQuery(async () => (desk ? (await db().proposals.orderBy("updatedAt").reverse().toArray()).filter((p) => p.status !== "archived") : []), [desk]);
  const [picked, setPicked] = useState<string | null>(null);
  const site = proposals?.find((p) => p.id === picked) ?? proposals?.[0];
  useFrame(desk ? "research" : null, site ? { id: site.id, name: nameOf(site), negotiable: !openQuestion(site)?.blocking } : null);
  const news = useNews(desk || !id);
  const host = useHost();

  const turns = talk?.turns ?? [];
  const last = turns.at(-1);
  // An answer is saved first and shown a moment later. The progress card stays until it is there.
  const shown = last?.role === "assistant" && turns.at(-2)?.id === working?.turnId;
  useEffect(() => {
    if (shown) setWorking(null);
  }, [shown]);
  const deskNow = useRef(desk);
  deskNow.current = desk;
  // A question without an answer: it failed, or the app was closed while it was being answered.
  const failed = useMemo<PendingTurn | null>(() => {
    if (busy || last?.role !== "user") return null;
    const p = problem?.turnId === last.id ? problem : { fault: { ...fault("cancelled"), message: "The app closed before this question was answered.", action: "Retry to ask it again." }, at: last.at, secs: 0 };
    return { turnId: last.id, proposalId: null, request: last.text, attachments: (last.attachments ?? []).map((a) => ({ ...a, mediaType: "", data: "" })), resume: null, fault: p.fault, local: false, at: p.at, secs: p.secs };
  }, [busy, last, problem]);

  useEffect(() => {
    if (!turns.length) return;
    const t = setTimeout(() => {
      const last = deskNow.current && document.querySelector("[data-last-question]");
      if (last) last.scrollIntoView({ block: "start", behavior: "smooth" });
      else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
    }, 60);
    return () => clearTimeout(t);
  }, [turns.length, busy, failed]);

  const ask = async (t: Talk) => {
    const turn = t.turns.at(-1)!;
    const at = new Date().toISOString();
    const stopped = (f: Fault, from = Date.now()) => setProblem({ turnId: turn.id, fault: f, at, secs: Math.round((Date.now() - from) / 1000) });
    setProblem(null);
    if (engine.blocked) return stopped(fault(engine.blocked, "", null, engine.ai.id));
    const c = new AbortController();
    abort.current = c;
    const startedAt = Date.now();
    setWorking({ startedAt, search: "", turnId: turn.id });
    setFreshSince(startedAt - 1000);
    try {
      const saved = await answerLast(t.id, c.signal, (search) => setWorking((w) => w && { ...w, search }));
      playBuildStep();
      if (!saved) setWorking(null);
    } catch (e) {
      if (c.signal.aborted) {
        // Stopped on purpose: the words go back into the box.
        await edit(t);
        toast("Stopped. Your question is back in the box.", "info");
      } else stopped(e instanceof AIError ? e.fault : { ...fault("other"), message: e instanceof Error ? e.message : fault("other").message }, startedAt);
      setWorking(null);
    }
  };

  const open = (next: string | null) => {
    setLocalId(next);
    setProblem(null);
    setFreshSince(null);
    router.replace(next ? `/intel?id=${next}` : "/intel");
  };

  const send = async (words = draft.trim()) => {
    const text = words || (files.length ? (files.some((f) => f.kind === "image") ? PHOTO_ONLY : FILE_ONLY) : "");
    if (busy || !text) return;
    // Sounds must start inside the tap for iPhone to allow them later.
    unlockBuildSounds();
    const t = await addQuestion(talk, text, files);
    setDraft("");
    setFiles([]);
    if (t.id !== id) open(t.id);
    await ask(t);
  };

  /** Takes the open question back into the box. */
  const edit = async (t: Talk) => {
    const back = await takeBack(t.id);
    if (!back) return;
    if (t.turns.length === 1) open(null);
    setDraft(back.text === PHOTO_ONLY || back.text === FILE_ONLY ? "" : back.text);
    setFiles(back.files);
  };

  const drop = async (t: Talk) => {
    await takeBack(t.id);
    if (t.turns.length === 1) open(null);
  };

  useResend(failed, busy, engine.link, () => talk && void ask(talk));

  /** Puts words into the box, with the cursor behind them. */
  const start = (text: string) => {
    setDraft(text);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(text.length, text.length);
    });
  };

  const pick = (i: number) => (i === 1 ? photoRef.current?.click() : start(i === 0 ? STARTS[0].text : CUSTOMER));
  const working_ = working && !shown && <WorkingCard working={searching(AI, working, last?.attachments?.some((a) => a.kind === "image") ? "Looking at your photo" : "Reading your question", "is writing the answer")} onStop={() => abort.current?.abort()} />;
  const failed_ = failed && talk && <FaultCard turn={failed} engine={engine} existing={false} onRetry={() => void ask(talk)} onEdit={() => void edit(talk)} onDismiss={() => void drop(talk)} />;
  // Only the desktop look has this part. It is kept while the window is narrow, so changed words are still there afterwards.
  const note = host ? turns.findLast((t) => t.note) : undefined;
  const [wording, keptWording] = keep(host, note && <Wording key={note.id} text={note.note!} site={site} />);
  const updates = <NewsList web={web} bare={desk} from={news} onAsk={(q) => void send(q)} />;

  return (
    <>
      {desk ? (
        <TopBar from={<span>Workspace</span>} at="Pest Intelligence">
          <span className="psx-state !mr-1">
            <ClaudeStatus engine={engine} />
          </span>
          {id && !busy && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => open(null)}>
              <SquarePen size={15} /> New question
            </button>
          )}
        </TopBar>
      ) : (
        <PageHeader
          vtTarget
          title="Pest Intelligence"
          eyebrow={<ClaudeStatus engine={engine} />}
          back="/"
          actions={
            id && !busy ? (
              <button className="flex h-10 w-10 items-center justify-center rounded-full text-ink2 hover:bg-surface2 hover:text-ink" onClick={() => open(null)} aria-label="New question">
                <SquarePen size={19} />
              </button>
            ) : undefined
          }
        />
      )}
      <ChatBody
        dock={
          <div className="pb-safe mx-auto max-w-3xl px-3 pt-6">
            <MessageBox inputRef={inputRef} fileRef={photoRef} label="Ask Pest Intelligence" placeholder={turns.length ? "Ask a follow-up…" : "Ask a question…"} draft={draft} setDraft={setDraft} files={files} setFiles={setFiles} busy={busy} onSend={() => void send()} onStop={() => abort.current?.abort()} most={6} />
            <p className="px-2 pb-2 pt-1.5 text-[11.5px] leading-snug text-ink3">
              {web ? (
                "Looks things up on the web. Your proposals and prices are not sent along."
              ) : (
                <>
                  Web lookups are off, so nothing is checked online.{" "}
                  <Link href="/settings#ai" className="font-medium text-red">
                    Turn on
                  </Link>
                </>
              )}
            </p>
          </div>
        }
      >
        {desk ? (
          <DeskResearch
            turns={turns}
            missing={!!id && loaded === null && !busy}
            loading={!!id && loaded === undefined}
            started={!!id}
            freshSince={freshSince}
            working={working_}
            failed={failed_}
            updates={updates}
            wording={wording}
            starts={STARTS}
            onPick={pick}
            onOpen={open}
            kind={draft.startsWith(CUSTOMER.trim()) ? 2 : files.some((f) => f.kind === "image") ? 1 : 0}
            onKind={(i) => (i === 0 ? start(draft.trim() === CUSTOMER.trim() ? "" : draft) : i === 1 ? photoRef.current?.click() : start(draft.startsWith(CUSTOMER) ? draft : CUSTOMER + draft))}
            onAsk={start}
            site={site}
            sites={proposals ?? []}
            onSite={setPicked}
          />
        ) : (
          <>
            {!id && (
              <Start onPick={pick} onOpen={open}>
                {updates}
              </Start>
            )}
            {id && loaded === undefined && (
              <p role="status" className="msg-in mt-10 flex items-center justify-center gap-2.5 text-[14px] text-ink3" style={{ animationDelay: "300ms", animationFillMode: "both" }}>
                <Spinner size={15} /> Opening your question
              </p>
            )}
            {id && loaded === null && !busy && <p className="mt-10 text-center text-[14px] text-ink3">This conversation is no longer on this device.</p>}
            <div className="space-y-3">
              {turns.map((t) => (t.role === "user" ? <UserBubble key={t.id} text={t.text} attachments={t.attachments ?? []} previews={t.attachments?.map((a) => a.thumb)} /> : <Answer key={t.id} t={t} fresh={freshSince != null && new Date(t.at).getTime() >= freshSince} />))}
              {working_}
              {failed_}
            </div>
          </>
        )}
      </ChatBody>
      {keptWording}
    </>
  );
}

function Start({ onPick, onOpen, children }: { onPick: (i: number) => void; onOpen: (id: string) => void; children: React.ReactNode }) {
  const talks = useLiveQuery(listTalks, []);
  return (
    <div>
      <h2 className="hud-title font-display text-[28px] font-bold uppercase leading-none tracking-tight">What do you want to know?</h2>
      <GetReady className="mt-4" aiOnly />
      <div className="stagger mt-4 grid gap-2 sm:grid-cols-3">
        {STARTS.map((s, i) => (
          <button key={s.title} onClick={() => onPick(i)} className="card press flex gap-3 p-3.5 text-left sm:flex-col">
            <s.icon size={20} className="mt-0.5 shrink-0 text-red" />
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold">{s.title}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-ink3">{s.text}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="mt-6">{children}</div>
      {!!talks?.length && (
        <>
          <SectionTitle>Earlier questions</SectionTitle>
          <div className="card divide-hair overflow-hidden">
            {talks.map((t) => (
              <div key={t.id} className="flex items-center">
                <button className="row-press min-w-0 flex-1 px-4 py-3 text-left hover:bg-surface2/60" onClick={() => onOpen(t.id)}>
                  <span className="block truncate text-[14px] font-medium">{t.title}</span>
                  <span className="mt-0.5 block text-[12px] text-ink3">{relTime(t.updatedAt)}</span>
                </button>
                <button className="mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink3 hover:text-ink" aria-label={`Delete “${t.title}”`} onClick={() => confirm("Delete this conversation from this device?") && void deleteTalk(t)}>
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
