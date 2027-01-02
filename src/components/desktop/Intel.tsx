"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { SquarePen } from "lucide-react";
import { ClaudeStatus } from "@/components/ClaudeStatus";
import { ChatBody, UserBubble } from "@/components/chat/ChatBody";
import { FaultCard } from "@/components/chat/FaultCard";
import { MessageBox } from "@/components/chat/MessageBox";
import { useResend, useWakeLock } from "@/components/chat/keepGoing";
import { WorkingCard } from "@/components/chat/Reply";
import { Answer } from "@/components/intel/Answer";
import { NewsList, useNews } from "@/components/intel/NewsList";
import { CUSTOMER, FILE_ONLY, PHOTO_ONLY, Start, STARTS } from "@/components/intel/Start";
import { searching } from "@/components/intel/steps";
import { useToast } from "@/components/shell/Toast";
import { PageHeader, Spinner } from "@/components/ui";
import { fault } from "@/lib/ai/meta";
import { playBuildStep, unlockBuildSounds } from "@/lib/chime";
import { useAI, useEngine, useSettings } from "@/lib/client";
import type { PendingTurn } from "@/lib/composer/pending";
import { db } from "@/lib/db";
import { useFrame } from "@/lib/desktop/view";
import { linking, placeOf, unlinking } from "@/lib/intel/link";
import { answer, shownRun, stopRun, useRun } from "@/lib/intel/runs";
import { addQuestion, getTalk, linkTalk, takeBack, type Talk } from "@/lib/intel/talks";
import { usesMemory } from "@/lib/intel/specialists";
import { changeUnsent, clearUnsent, moveUnsent, unsentAt, useUnsent } from "@/lib/intel/unsent";
import type { ID, Proposal } from "@/lib/types";
import { nameOf, TopBar } from "./Frame";
import { keep, useHost } from "./keep";
import { LinkBar, ProposalPicker } from "./Proposals";
import { StellarPanel, type FocusProps } from "./StellarPanel";
import { DeskResearch } from "./Research";
import { useDesktopLook } from "./useDesktopLook";
import { UseInProposal } from "./UseInProposal";

/**
 * Pest Intelligence on a computer. It stands on its own: nothing from a proposal is shown, chosen or
 * sent unless the rep links one, and then it is exactly that one. The address says which conversation is
 * open and which proposal a new question is linked to, so going back and reloading come out right.
 */
export function DeskIntel({ params }: { params: { get(name: string): string | null } }) {
  const wide = useDesktopLook("research");
  useFrame(wide ? "research" : null, null);
  return <IntelSession params={params} />;
}

/** The fullscreen Commercial dashboard and normal route use one conversation controller. */
export function IntelSession({ params, focus }: { params: { get(name: string): string | null }; focus?: FocusProps }) {
  const AI = useAI().name;
  const engine = useEngine();
  const settings = useSettings();
  const router = useRouter();
  const toast = useToast();
  const wide = useDesktopLook("research");
  const embedded = !!focus;

  const [atTalk, atProposal] = [params.get("id"), params.get("proposal")];
  // Where a click already leads, until the address has followed.
  const [ahead, setAhead] = useState<{ id: ID | null; link: ID | null } | null>(null);
  useEffect(() => setAhead(null), [atTalk, atProposal]);
  const { id, link: wanted } = ahead ?? { id: atTalk, link: atTalk ? null : atProposal };
  // undefined while loading, null when there is no such conversation.
  const loaded = useLiveQuery(async () => (id ? ((await getTalk(id)) ?? null) : null), [id]);
  const talk = loaded?.id === id ? (loaded ?? null) : null;
  const turns = talk?.turns ?? [];
  const last = turns.at(-1);

  // ── The linked proposal: the one that was named, or none ──
  const link = id ? (talk?.proposalId ?? null) : wanted;
  const found = useLiveQuery(async () => (link ? { id: link, p: (await db().proposals.get(link)) ?? null } : null), [link]);
  const site = link && found?.id === link ? found.p : null;
  const lost = !!link && found?.id === link && !found.p;
  const [gone, setGone] = useState(false);
  useEffect(() => {
    // A new question can't be linked to something that isn't there. It goes on without a link.
    if (!lost || id) return;
    setGone(true);
    setAhead({ id: null, link: null });
    if (focus) focus.onRoute(null, null);
    else router.replace("/intel");
  }, [lost, id, router]);
  useEffect(() => {
    if (link || id) setGone(false);
  }, [link, id]);

  // ── What is typed but not sent belongs to this conversation, or to this account's new question ──
  // A private draft must never appear prefilled in the general web research composer.
  const draftAt = (conversation: ID | null, account: ID | null) =>
    (embedded ? "stellar:" : "") + placeOf(conversation, account);
  const place = draftAt(id, link);
  const { text: draft, files } = useUnsent(place);
  const account = (text: string, n: number, from: ID | null) => (text || n ? (link ?? from) : null);
  const setDraft = (v: string | ((s: string) => string)) =>
    changeUnsent(place, (u) => {
      const text = typeof v === "function" ? v(u.text) : v;
      return { text, from: account(text, u.files.length, u.from) };
    });
  const setFiles: React.ComponentProps<typeof MessageBox>["setFiles"] = (v) =>
    changeUnsent(place, (u) => {
      const next = typeof v === "function" ? v(u.files) : v;
      return { files: next, from: account(u.text, next.length, u.from) };
    });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);

  // ── The answer that is on its way in this conversation ──
  const { run, problem, since } = useRun(id);
  const busy = !!run;
  const web = settings?.ai.researchEnabled !== false;
  const news = useNews(!embedded);
  useWakeLock(busy);
  // An answer is saved first and shown a moment later. The progress card stays until it is there.
  const shown = last?.role === "assistant" && turns.at(-2)?.id === run?.turnId;
  useEffect(() => {
    if (shown && id) {
      shownRun(id);
      if (last && turns.length > 1) focus?.pulse(turns[turns.length - 2].text, last.text);
    }
  }, [shown, id]);
  // A question without an answer: it failed, or the app was closed while it was being answered.
  const failed = useMemo<PendingTurn | null>(() => {
    if (busy || last?.role !== "user") return null;
    // The full-screen view opens the last conversation by itself, also in a second window while the first one still waits for the answer.
    const elsewhere = embedded && Date.now() - new Date(last.at).getTime() < 3 * 60_000;
    const message = elsewhere ? "This question has no answer here yet. The app was closed while it was being answered, or another window is still working on it." : "The app closed before this question was answered.";
    const p = problem?.turnId === last.id ? problem : { fault: { ...fault("cancelled"), message, action: "Retry to ask it again." }, at: last.at, secs: 0 };
    return { turnId: last.id, proposalId: null, request: last.text, attachments: (last.attachments ?? []).map((a) => ({ ...a, mediaType: "", data: "" })), resume: null, fault: p.fault, local: false, at: p.at, secs: p.secs };
  }, [busy, last, problem, embedded]);

  const wideNow = useRef(wide);
  wideNow.current = wide;
  useEffect(() => {
    if (embedded || !turns.length) return;
    const t = setTimeout(() => {
      const q = wideNow.current && document.querySelector("[data-last-question]");
      if (q) q.scrollIntoView({ block: "start", behavior: "smooth" });
      else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
    }, 60);
    return () => clearTimeout(t);
  }, [turns.length, busy, failed, embedded]);

  const open = (next: ID | null, to: ID | null = null, how: "push" | "replace" = "push") => {
    setAhead({ id: next, link: to });
    if (focus) return focus.onRoute(next, to);
    router[how](next ? `/intel?id=${encodeURIComponent(next)}` : to ? `/intel?proposal=${encodeURIComponent(to)}` : "/intel");
  };

  const ask = async (t: Talk) => {
    const question = t.turns.at(-1);
    if (question) focus?.pulse(question.text);
    const r = await answer(t, engine);
    if (r !== "answered") focus?.pulse("");
    if (r === "answered") playBuildStep();
    if (r !== "stopped") return;
    // Stopped on purpose: the words go back into the box.
    await edit(t);
    toast("Stopped. Your question is back in the box.", "info");
  };
  const askRef = useRef(ask);
  askRef.current = ask;

  // A double click is one question. Its second click would ask again, or hit the Stop that appears in the same place.
  const sent = useRef({ at: -1e4, text: "" });
  const justNow = () => performance.now() - sent.current.at < 600;
  // The button hands its click over, and the click says whether it is the second of two.
  const halt = (e?: unknown) => {
    if (id && !(justNow() && ((e as { detail?: number } | undefined)?.detail ?? 0) > 1)) stopRun(id);
  };
  /** Sends the box, or words from somewhere else on the page as a question of their own. */
  const send = async (words?: string) => {
    const own = words == null,
      typed = own ? unsentAt(place) : { text: words, files: [] };
    const text = typed.text.trim() || (typed.files.length ? (typed.files.some((f) => f.kind === "image") ? PHOTO_ONLY : FILE_ONLY) : "");
    if ((own && (busy || (justNow() && text === sent.current.text))) || !text || (focus && id && !talk)) return;
    if (own) sent.current = { at: performance.now(), text };
    focus?.skip();
    unlockBuildSounds();
    // Something new starts a conversation of its own, so nothing said before goes along with it.
    const t = await addQuestion(own ? talk : null, text, typed.files, lost ? null : link, focus ? "auto" : undefined);
    if (own) clearUnsent(place);
    if (t.id !== id) open(t.id, null, id ? "push" : "replace");
    await ask(t);
  };

  /** Takes the open question back into the box it came from. */
  const edit = async (t: Talk) => {
    const back = await takeBack(t.id);
    if (!back) return;
    // A private question never goes back into the ordinary page's box: the next Send there may search the web with it.
    const secret = !embedded && usesMemory(t.turns.at(-1));
    const only = t.turns.length === 1,
      to = (secret ? "stellar:" : "") + draftAt(only ? null : t.id, t.proposalId ?? null);
    if (secret) toast("This question was for Master Memory. It waits in Pest Intelligence on the dashboard.", "info");
    changeUnsent(to, (u) => ({ text: [u.text, back.text === PHOTO_ONLY || back.text === FILE_ONLY ? "" : back.text].filter(Boolean).join("\n\n"), files: [...u.files, ...back.files].slice(0, 6), from: t.proposalId ?? null }));
    if (only && idNow.current === t.id) open(null, t.proposalId ?? null, "replace");
  };
  const idNow = useRef(id);
  idNow.current = id;
  const drop = async (t: Talk) => {
    await takeBack(t.id);
    // In the full-screen view nothing shows a link, so a new chat there starts without one.
    if (t.turns.length === 1) open(null, embedded ? null : t.proposalId ?? null, "replace");
  };
  useResend(failed, busy, engine.link, () => talk && void askRef.current(talk));

  // ── Link proposal, Change and Unlink ──
  const [picking, setPicking] = useState(false);
  const linkTo = async (p: Proposal) => {
    const was = site;
    const plan = linking({ talk, link: lost ? null : link, from: unsentAt(place).from }, p.id);
    if (plan.talk === "same" && talk) {
      if (talk.proposalId !== p.id) await linkTalk(talk.id, p.id);
      return;
    }
    if (p.id === link) return;
    const left = !talk && (unsentAt(place).text.trim() || unsentAt(place).files.length);
    if (plan.unsent === "along") moveUnsent(place, placeOf(null, p.id), p.id);
    else if (left && !link) moveUnsent(place, placeOf(null, unsentAt(place).from));
    open(null, p.id, talk ? "push" : "replace");
    if (talk) toast(`A new question for ${nameOf(p)}. The conversation${was ? ` about ${nameOf(was)}` : ""} is kept under Earlier questions.`, "info");
    else if (left && plan.unsent === "stays") toast(`What you typed stays with ${was ? nameOf(was) : "the proposal it was for"}. This question starts empty.`, "info");
  };
  const unlink = () => {
    if (unlinking({ talk }).unsent === "along") moveUnsent(place, placeOf(null, null));
    open(null, null, talk ? "push" : "replace");
    if (talk) toast(`Unlinked. This is a new question of its own${site ? `, and the conversation about ${nameOf(site)} is kept under Earlier questions` : ""}.`, "info");
  };

  /** Puts words into the box, with the cursor behind them. What is already typed stays. */
  const put = (text: string) => {
    setDraft(text);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(text.length, text.length);
    });
  };
  const bare = draft.startsWith(CUSTOMER.trim()) ? draft.slice(CUSTOMER.length).trimStart() : draft;
  const kind = draft.startsWith(CUSTOMER.trim()) ? 2 : files.some((f) => f.kind === "image") ? 1 : 0;
  const pick = (i: number) => {
    if (i === 1) return photoRef.current?.click();
    if (i === 2) return put(CUSTOMER + (bare || (site ? [nameOf(site), site.property.address.city, site.property.address.state].filter(Boolean).join(", ") : "")));
    put(bare.trim() ? bare : id ? "" : STARTS[0].text);
  };

  const hosts = [useHost(), useHost()] as const;
  const [box, keptBox] = keep(hosts[0], <MessageBox inputRef={inputRef} fileRef={photoRef} label="Ask Pest Intelligence" placeholder={turns.length ? "Ask a follow-up…" : "Ask a question…"} draft={draft} setDraft={setDraft} files={files} setFiles={setFiles} busy={busy} onSend={() => void send()} onStop={halt} most={6} />);
  const noted = turns.findLast((t) => t.role === "assistant");
  const [wording, keptWording] = keep(hosts[1], noted && !busy && <UseInProposal key={noted.id} text={noted.note ?? ""} site={site} />);
  const privacy = (
    <p className="px-2 pb-2 pt-1.5 text-[11.5px] leading-snug text-ink3">
      {web ? (
        <>
          Only what you type and attach {turns.length ? "in this conversation" : "here"} goes to {AI}, which can look it up on the web.{" "}
        </>
      ) : (
        <>
          Only what you type and attach {turns.length ? "in this conversation" : "here"} goes to {AI}. Web lookups are off, so nothing is checked online.{" "}
          <Link href="/settings#ai" className="font-medium text-red">
            Turn on
          </Link>
          .{" "}
        </>
      )}
      {site ? "The link stays on this device, and nothing from the proposal is added." : "Nothing from your proposals is added."}
    </p>
  );
  const working = run && !shown && <WorkingCard working={searching(AI, run, last?.attachments?.some((a) => a.kind === "image") ? "Looking at your photo" : "Reading your question", "is writing the answer")} onStop={() => id && stopRun(id)} />;
  const failure = failed && talk && <FaultCard turn={failed} engine={engine} existing={false} onRetry={() => void ask(talk)} onEdit={() => void edit(talk)} onDismiss={() => void drop(talk)} />;
  const updates = <NewsList web={web} bare={wide} from={news} onAsk={(q) => void send(q)} />;
  const bar = <LinkBar site={site} lost={gone || (lost && !!id)} busy={busy} onLink={() => setPicking(true)} onUnlink={unlink} />;
  const loading = !!id && loaded === undefined,
    missing = !!id && loaded === null && !busy;

  if (focus) return (
    <>
      <StellarPanel focus={focus} id={id} turns={turns} busy={busy} box={box}
        fault={failure} search={run?.search} loading={loading} missing={missing} put={put}
        draft={draft} photo={files.some((f) => f.kind === "image")} resume={(next) => open(next)} />
      {keptBox}
    </>
  );
  return (
    <>
      {wide ? (
        <TopBar from={<span>Workspace</span>} at="Pest Intelligence">
          <span className="psx-state !mr-1">
            <ClaudeStatus engine={engine} />
          </span>
          {(id || link) && (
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
          (!wide || id) && (
            <div className="pb-safe mx-auto max-w-3xl px-3 pt-6">
              {box}
              {privacy}
            </div>
          )
        }
      >
        {wide ? (
          <DeskResearch turns={turns} missing={missing} loading={loading} started={!!id} freshSince={since ?? null} bar={bar} box={!id && box} privacy={!id && privacy} working={working} failed={failure} updates={updates} wording={wording} kind={kind} onKind={pick} onOpen={(t) => open(t)} onAsk={(t) => put([bare.trim(), t].filter(Boolean).join("\n\n"))} site={site} />
        ) : (
          <>
            <div className="mb-4">{bar}</div>
            {!id && (
              <Start onPick={pick} onOpen={(t) => open(t)}>
                {updates}
              </Start>
            )}
            {loading && (
              <p role="status" className="msg-in mt-10 flex items-center justify-center gap-2.5 text-[14px] text-ink3" style={{ animationDelay: "300ms", animationFillMode: "both" }}>
                <Spinner size={15} /> Opening your question
              </p>
            )}
            {missing && <p className="mt-10 text-center text-[14px] text-ink3">This conversation is no longer on this device.</p>}
            <div className="space-y-3">
              {turns.map((t) => (t.role === "user" ? <UserBubble key={t.id} text={t.text} attachments={t.attachments ?? []} previews={t.attachments?.map((a) => a.thumb)} /> : <Answer key={t.id} t={t} fresh={since != null && new Date(t.at).getTime() >= since} />))}
              {working}
              {failure}
            </div>
          </>
        )}
      </ChatBody>
      {keptBox}
      {keptWording}
      <ProposalPicker open={picking} title={site ? "Change the linked proposal" : "Link a proposal"} note="Its name and field notes are shown next to your question, on this device. Nothing from it is sent, and it isn’t changed." current={link} onPick={(p) => void linkTo(p)} onClose={() => setPicking(false)} />
    </>
  );
}
