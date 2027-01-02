"use client";
import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { BookOpen, History, House, Info, Pause, Play, Search, SquarePen, X, Maximize, Minimize } from "lucide-react";
import { AIPicker } from "@/components/AIPicker";
import { Answer } from "@/components/intel/Answer";
import { UserBubble } from "@/components/chat/ChatBody";
import { useEngine, useSettings } from "@/lib/client";
import { listTalks, type TalkTurn } from "@/lib/intel/talks";
import { planQuestion, usesMemory } from "@/lib/intel/specialists";
import { useMasterMemory } from "@/lib/memory";

export type Flight = (question: string, reply?: string) => void;
export type FocusProps = {
  home: () => void;
  onRoute: (id: string | null, proposal: string | null) => void;
  paused: boolean;
  toggle: () => void;
  pulse: Flight;
  forming: boolean;
  skip: () => void;
};
const example = "Flies near the dishwasher. What should I inspect and how do I explain it to the customer?";
const labels = {
  sales: "Sales",
  trainer: "Sales coaching",
  scope: "Service scope",
  entomologist: "Entomology",
  memory: "Master Memory",
};
type Resume = (id: string | null, matched?: string) => void;
/** Words as they are read: an answer is stored with its marks for bold and lists. */
const read = (s: string) => s.replace(/[*_#`]+/g, "");

function Conversations({ current, resume }: { current: string | null; resume: Resume }) {
  const [term, change] = useState("");
  const query = useDeferredValue(term).trim().toLocaleLowerCase();
  const chats = useLiveQuery(listTalks, []);
  const visible = chats?.filter(t => !query || t.title.toLocaleLowerCase().includes(query) ||
    t.turns.some(m => read(m.text).toLocaleLowerCase().includes(query)));
  return (
    <>
      <div className="stellar-find">
        <Search size={18} aria-hidden />
        <input type="search" aria-label="Search chats" placeholder="Search questions and answers" value={term}
          onChange={e => change(e.target.value)} autoFocus />
      </div>
      <div className="stellar-history-list">
        {!visible && <p>Opening chats…</p>}
        {visible?.length === 0 && <p>{query ? "No matching chats." : "Your first question will start a saved chat on this device."}</p>}
        {visible?.map(t => {
          const match = query ? t.turns.find(m => read(m.text).toLocaleLowerCase().includes(query)) : undefined;
          const preview = read((match ?? t.turns.at(-1))?.text ?? "");
          return (
            <button key={t.id} aria-current={current === t.id ? "true" : undefined} onClick={() => resume(t.id, match?.id)}>
              <strong>{t.title}</strong>
              {preview && preview !== t.title && <span>{preview.slice(0, 220)}</span>}
              <small>{new Date(t.updatedAt).toLocaleString(undefined, {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}
                {" · "}{t.turns.length} {t.turns.length === 1 ? "message" : "messages"}{current === t.id ? " · Current" : ""}</small>
            </button>
          );
        })}
      </div>
    </>
  );
}

export function StellarPanel({focus, box, id, turns, busy, fault, loading, missing, put, resume, search, draft, photo}: {
  focus: FocusProps;
  box: ReactNode;
  id: string | null;
  turns: TalkTurn[];
  busy: boolean;
  fault: ReactNode;
  loading: boolean;
  missing: boolean;
  put: (q: string) => void;
  resume: Resume;
  search?: string;
  draft: string;
  photo: boolean;
}) {
  const help = useRef<HTMLDialogElement>(null), history = useRef<HTMLDialogElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const engine = useEngine();
  const [fullscreen, showFull] = useState(false);
  const [hint, warn] = useState(false);
  const [browsing, browse] = useState(false);
  useEffect(() => {
    const update = () => { showFull(!!document.fullscreenElement); warn(false); };
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  const expand = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { warn(true); }
  };
  const thread = !!(id || turns.length || busy || fault);
  const waiting = focus.forming && !fault;
  const last = turns.at(-1);
  const planned = draft.trim() || photo ? planQuestion(draft, turns, photo) : [];
  const memory = planned.includes("memory") || (!!busy && (last?.skills?.includes("memory") || last?.specialist === "memory"));
  const standard = useMasterMemory().state;
  const goes = useSettings()?.ai.researchEnabled === false ? engine.ai.name : engine.ai.name + ", which can search the web";
  // Private answers stay out of an ordinary question. Without a word about it, the rep would expect them to go along.
  const apart = !memory && !!draft.trim() && turns.some((t) => usesMemory(t));
  const full = id ? "/intel?id=" + encodeURIComponent(id) : "/intel";
  const [target, selectTarget] = useState<{chat:string; turn:string} | null>(null);
  const go = (next:string | null, matched?:string) => {
    selectTarget(next && matched ? {chat:next, turn:matched} : null);
    history.current?.close();
    focus.skip();
    resume(next);
  };
  const look = () => { browse(true); history.current?.showModal(); };
  useLayoutEffect(() => {
    const pane = scroll.current;
    if (!pane) return;
    if (target && target.chat === id && !loading && turns.length) {
      const match = Array.from(pane.querySelectorAll<HTMLElement>("[data-message]")).find(m => m.dataset.message === target.turn);
      if (match) {
        pane.scrollTop = match.offsetTop - 12;
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
          match.animate?.([{backgroundColor: "#ebd89f1c"}, {backgroundColor: "transparent"}], {duration:1200});
        }
        return;
      }
    }
    const newest = pane.querySelector<HTMLElement>("[data-newest]");
    // After a long question, such as a pasted email, its own words would fill the view and hide the answer.
    const reply = newest && newest.offsetHeight > pane.clientHeight * 0.45 ? (newest.nextElementSibling as HTMLElement | null) : null;
    pane.scrollTop = newest && !waiting ? (reply ? reply.offsetTop - 72 : newest.offsetTop - 10) : pane.scrollHeight;
  }, [id, turns.length, waiting, loading, target, fault != null]);
  useEffect(() => {if (busy) selectTarget(null);}, [busy]);
  useEffect(() => {
    if (!loading && !missing && !busy && !browsing && !help.current?.open) {
      document.querySelector<HTMLTextAreaElement>(".stellar-form textarea")?.focus({preventScroll:true});
    }
  }, [loading, missing, busy, id, browsing]);
  return (
    <section className="stellar-panel" data-thread={thread} data-thinking={!!waiting}>
      <header>
        <button onClick={focus.home}><House />Home</button>
        <button aria-haspopup="dialog" onClick={look}><History />Chat history</button>
        <button onClick={() => go(null)} disabled={busy || !id}><SquarePen />New chat</button>
        <span className="flex-1" />
        <Link href={full}><BookOpen />Research workspace</Link>
        <button onClick={() => help.current?.showModal()}><Info />How it works</button>
        <button aria-label={focus.paused ? "Resume motion" : "Pause motion"} onClick={focus.toggle}>
          {focus.paused ? <Play /> : <Pause />}
        </button>
        {typeof document !== "undefined" && document.fullscreenEnabled && (
          <button aria-label={fullscreen ? "Exit full screen" : "Full screen"} onClick={expand}>
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>
        )}
      </header>
      {hint && <p role="status" className="text-center text-sm">Use your browser’s full screen command to hide its controls.</p>}
      <div className="stellar-reader" ref={scroll} role="log" aria-label="Conversation" aria-live="polite" tabIndex={thread ? 0 : -1}>
        {loading && !busy && <p>Opening conversation…</p>}
        {missing && <p>This conversation is unavailable. <button onClick={() => go(null)}>Start a new chat</button></p>}
        {turns.map((t, i) => (
          <div key={t.id} className="stellar-turn" data-message={t.id}
            data-newest={i === turns.length - (last?.role === "assistant" ? 2 : 1) || undefined}
            hidden={!!waiting && t === last && t.role === "assistant"}>
            {t.role === "user" ? (
              <UserBubble text={t.text} attachments={t.attachments ?? []} previews={t.attachments?.map((a) => a.thumb)} />
            ) : (
              <>
                <div className="stellar-byline">Pest Intelligence
                  {!!t.skills?.length && <span>{t.skills.map(k => labels[k]).join(" · ")}{usesMemory(t) && " · no web search"}</span>}
                </div>
                {/* Its line "without looking anything up" would be wrong here: the Master Memory was consulted. */}
                <Answer t={usesMemory(t) ? { ...t, searched: true } : t} desk fresh={false} />
              </>
            )}
          </div>
        ))}
        {fault}
      </div>
      <div className="stellar-form">
        {!thread && <h1>Pest Intelligence</h1>}
        {busy && <div className="stellar-working" role="status">{search || "Waiting for " + engine.ai.name + "…"}</div>}
        {waiting && <button className="stellar-working" onClick={focus.skip}>{busy ? "Skip animation" : "Show answer"}</button>}
        {!loading && !missing && box}
        {!thread && <button style={{visibility: draft || photo ? "hidden" : "visible"}} className="stellar-example" onClick={() => put(example)}>Try “{example}”</button>}
        <div className="stellar-privacy" role="status">
          {memory && standard !== undefined && standard !== "loaded" ? (
            <>Master Memory isn’t loaded on this device. <Link href="/settings#private">{standard === "locked" ? "Unlock it" : "Load it"}</Link> first, then ask again.</>
          ) : memory ? (
            <>Master Memory · Your loaded standard, conversation and recent attachments go to {engine.ai.name}. Web search is off.{" "}
              <Link href="/settings#private">Memory settings</Link></>
          ) : apart ? (
            <>Your chat goes to {goes}, without the Master Memory part. Say “use Master Memory” to include it. History stays on this device. </>
          ) : (
            <>Your chat and recent attachments go to {goes}. History stays on this device. </>
          )}
          {engine.blocked && <Link href="/settings#ai"> Check AI connection</Link>}
        </div>
      </div>
      <dialog ref={history} aria-labelledby="stellar-history-heading" className="stellar-history" onClose={() => browse(false)}
        onClick={e => {if (e.target === e.currentTarget && e.clientX > e.currentTarget.getBoundingClientRect().right) history.current?.close();}}>
        <button className="float-right" onClick={() => history.current?.close()} aria-label="Close history"><X /></button>
        <h2 id="stellar-history-heading">Chat history</h2>
        {browsing && <Conversations current={id} resume={go} />}
      </dialog>
      <dialog ref={help} aria-label="How it works">
        <button className="float-right" onClick={() => help.current?.close()} aria-label="Close help"><X /></button>
        <h2>How it works</h2>
        <p>Ask in your own words. Pest Intelligence brings together insect identification, Orkin sales, coaching and scope writing in one reply. Try asking what to inspect, then say “Turn that into a scope.”</p>
        <p>Ask “What does our Master Memory say?” to consult your loaded proposal standard. The private exchange stays out of later web research. Nothing changes your proposal automatically.</p>
        <p>Use Chat history to find a question or answer on this device. New chat starts a separate conversation. Open Research workspace for proposal links, sources and saved chat management.</p>
        <h3>AI connection</h3>
        {busy ? <p>{engine.ai.name} is working. Wait or stop before switching.</p> : <AIPicker />}
        <Link href="/settings#ai">Connection settings</Link>
      </dialog>
    </section>
  );
}
