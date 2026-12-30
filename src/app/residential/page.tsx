"use client";

import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import clsx from "clsx";
import { FileText, GraduationCap, NotebookPen, Settings2, SquarePen, Trash2 } from "lucide-react";
import { ChatBody, UserBubble } from "@/components/chat/ChatBody";
import { useWakeLock } from "@/components/chat/keepGoing";
import { Dock, type Target } from "@/components/residential/Dock";
import { Example, EXAMPLE_TARGETS, EXAMPLE_TITLE } from "@/components/residential/Example";
import { NotAnswered, Progress, Reply } from "@/components/residential/Reply";
import { Review } from "@/components/residential/Review";
import { GetResidentialReady, ResidentialSettings } from "@/components/residential/Setup";
import { useResidential, type ResidentialState } from "@/components/residential/useResidential";
import { useToast } from "@/components/shell/Toast";
import { PageHeader, SectionTitle, Spinner } from "@/components/ui";
import { playBuildStep, unlockBuildSounds } from "@/lib/chime";
import { withBase } from "@/lib/base";
import { relTime } from "@/lib/client";
import { caseSteps } from "@/lib/residential/checks";
import { again, answer, send, stopNow, takeBack, unsettled, useDesk } from "@/lib/residential/desk";
import { deleteJob, getJob, listJobs } from "@/lib/residential/store";

const STARTS = [
  { icon: NotebookPen, title: "Build a proposal", text: "Type or dictate your notes: findings, service codes, measurements, prices. Fragments are fine." },
  { icon: FileText, title: "BMS, work order or forms", text: "Ask for one after the proposal, or choose it next to the message box and start with it." },
  { icon: GraduationCap, title: "Walk through an example", text: "A made-up wood repair in three steps: the quote, an added door, the work order." },
];

export default function ResidentialPage() {
  return (
    <Suspense>
      <Residential />
    </Suspense>
  );
}

/** The state of the connection in a few words. It opens the settings when something has to be done there. */
function Status({ r, onOpen }: { r: ResidentialState; onOpen: () => void }) {
  if (!r.known) return <span>&nbsp;</span>;
  const [ok, words]: [boolean | null, ReactNode] = !r.pair
    ? [false, "Documents needed"]
    : !r.access
      ? [false, "Connect Claude"]
      : !r.online
        ? [false, "No internet"]
        : r.link === "up"
          ? [true, <>Claude connected<span className="hidden sm:inline"> · documents verified</span></>]
          : r.link === "checking"
            ? [null, "Connecting to Claude"]
            : [false, { key: "Key not accepted", credit: "Out of credit", model: "Model not available", busy: "Claude is busy" }[r.problem?.kind as string] ?? "Reconnecting to Claude"];
  const line = (
    <>
      <span className={clsx("relative inline-flex h-1.5 w-1.5 shrink-0", ok ? "text-ok" : ok === null ? "text-ink3" : "text-warn")}>
        {ok && <span className="build-ping absolute inset-0 rounded-full bg-current" />}
        <span className="relative h-1.5 w-1.5 rounded-full bg-current" />
      </span>
      <span className={ok === false ? "text-warn" : ""}>{words}</span>
    </>
  );
  return ok === false && r.online ? (
    <button className="inline-flex items-center gap-2 underline decoration-warn/40 underline-offset-4" onClick={onOpen} data-testid="residential-status">
      {line}
    </button>
  ) : (
    <span className="inline-flex items-center gap-2" data-testid="residential-status">
      {line}
    </span>
  );
}

function Residential() {
  const r = useResidential();
  const params = useSearchParams();
  const toast = useToast();
  const { working, answered, problem } = useDesk();

  const [localId, setLocalId] = useState<string | null | undefined>(undefined);
  const id = localId === undefined ? params.get("id") : localId;
  const loaded = useLiveQuery(async () => (id ? ((await getJob(id)) ?? null) : null), [id]);
  const job = loaded?.id === id ? (loaded ?? null) : null;
  const [draft, setDraft] = useState("");
  const [target, setTarget] = useState<Target>("auto");
  const [example, setExample] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [settings, setSettings] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const asked = useRef<HTMLDivElement>(null);
  const mine = working?.jobId === id ? working : null;
  const elsewhere = !!working && !mine;
  useWakeLock(!!working);

  const turns = job?.turns ?? [];
  const last = turns.at(-1);
  // The progress stays until the reply is on the screen.
  const arriving = !mine && last?.role === "user" && answered?.turnId === last.id ? answered : null;
  const progress = mine ?? arriving;
  const open = !!job && last?.role === "user" && !progress;
  const quotes = turns.filter((t) => t.kind === "proposal" && !t.held && !t.question).length;
  const inExample = job ? !!job.example : example;
  const steps = turns.filter((t) => t.role === "assistant" && !t.held && !t.question).length;

  useEffect(() => {
    if (!turns.length) return;
    // The last request goes to the top of the screen, so a reply is read from its beginning.
    const t = setTimeout(() => asked.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
    return () => clearTimeout(t);
  }, [turns.length, !!progress, open]);
  // A short sound when the answer to this job arrives.
  const was = useRef<string | null>(null);
  useEffect(() => {
    if (was.current && !working && was.current === id && last?.role === "assistant") playBuildStep();
    was.current = working?.jobId ?? null;
  }, [working, id, last]);

  const show = useCallback(
    (next: string | null) => {
      setLocalId(next);
      // Only the address changes. Nothing is loaded for it, so a bad connection can't reload the page and lose a request.
      window.history.replaceState(null, "", withBase(next ? `/residential?id=${next}` : "/residential"));
    },
    [],
  );
  const put = (text: string, t: Target = "auto") => {
    setDraft(text);
    setTarget(t);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(text.length, text.length);
    });
  };
  const ask = async (text: string, t: Target) => {
    if (!text.trim() || working) return;
    // Sounds must start inside the tap for iPhone to allow them later.
    unlockBuildSounds();
    try {
      const to = await send(job?.id ?? null, text.trim(), t, inExample ? { example: true, title: EXAMPLE_TITLE } : {});
      setDraft("");
      setTarget("auto");
      if (to !== id) show(to);
    } catch (e) {
      toast(e instanceof Error ? e.message : "That couldn’t be sent.", "warn");
    }
  };
  const edit = async () => {
    if (!job) return;
    const back = await takeBack(job.id);
    if (!back) return;
    if (back.empty) {
      setExample(!!job.example);
      show(null);
    }
    put(back.text, back.target);
  };
  const drop = async () => {
    if (job && (await takeBack(job.id))?.empty) show(null);
  };
  const fresh = () => {
    setExample(false);
    setDraft("");
    setTarget("auto");
    show(null);
  };
  const useStep = (i: number) => put(caseSteps[i].text, EXAMPLE_TARGETS[i]);

  return (
    <>
      <PageHeader
        vtTarget
        title="Residential"
        eyebrow={<Status r={r} onOpen={() => setSettings(true)} />}
        back="/"
        actions={
          <>
            {(id || example) && (
              <button className="flex h-10 w-10 items-center justify-center rounded-full text-ink2 hover:bg-surface2 hover:text-ink" onClick={fresh} aria-label="New job">
                <SquarePen size={19} />
              </button>
            )}
            <button className="flex h-10 w-10 items-center justify-center rounded-full text-ink2 hover:bg-surface2 hover:text-ink" onClick={() => setSettings(true)} aria-label="Residential settings">
              <Settings2 size={20} />
            </button>
          </>
        }
      />
      <ChatBody
        dock={
          <div className="pb-safe mx-auto max-w-3xl px-3 pt-6">
            <Dock inputRef={inputRef} draft={draft} setDraft={setDraft} target={target} setTarget={setTarget} choosing={choosing} setChoosing={setChoosing} busy={!!mine} off={!r.ready || elsewhere} placeholder={turns.length ? "Ask for a change…" : "Describe the job…"} onSend={() => void ask(draft, target)} onStop={stopNow} />
            <p className="px-2 pb-2 pt-1.5 text-[11.5px] leading-snug text-ink3">
              {elsewhere ? (
                <>
                  Claude is still working on another job.{" "}
                  <button className="font-medium text-red" onClick={() => show(working.jobId)}>
                    Open it
                  </button>
                </>
              ) : r.known && !r.ready ? (
                "Finish the setup above to send. What you type stays here."
              ) : !progress && unsettled(job) ? (
                "What you write is added to your last request, which has no accepted reply yet."
              ) : (
                "Live Claude, with your Master and Builder. Nothing from Commercial is used."
              )}
            </p>
          </div>
        }
      >
        {!id && !example && <Start r={r} onPick={(i) => (i === 2 ? (setExample(true), useStep(0)) : i === 1 ? setChoosing(true) : inputRef.current?.focus())} onOpen={show} />}
        {!id && example && (
          <div className="space-y-3">
            <GetResidentialReady r={r} />
            <Example done={0} onUse={useStep} onClose={fresh} />
          </div>
        )}
        {id && loaded === undefined && (
          <p role="status" className="msg-in mt-10 flex items-center justify-center gap-2.5 text-[14px] text-ink3" style={{ animationDelay: "300ms", animationFillMode: "both" }}>
            <Spinner size={15} /> Opening your job
          </p>
        )}
        {id && loaded === null && <p className="mt-10 text-center text-[14px] text-ink3">This job is no longer on this device.</p>}
        {job && (
          <div className="space-y-3">
            {turns.map((t, i) =>
              t.role === "user" ? (
                <div key={t.id} ref={i >= turns.length - 2 ? asked : undefined} className="scroll-mt-[calc(env(safe-area-inset-top)+84px)]">
                  <UserBubble text={t.text} attachments={[]} />
                </div>
              ) : (
                <Reply
                  key={t.id}
                  t={t}
                  latest={i === turns.length - 1 && !working}
                  canCompare={quotes > 1}
                  onNext={(say, to) => void ask(say, to)}
                  onCompare={() => setReviewing(true)}
                  onAgain={() => void again(job.id)}
                  onEdit={() => void edit()}
                />
              ),
            )}
            {progress && <Progress w={progress} onStop={stopNow} />}
            {open && (
              <NotAnswered
                message={problem?.turnId === last!.id ? problem.message : "The app closed before this was answered."}
                setup={problem?.turnId === last!.id && ["key", "credit", "model"].includes(problem.kind) ? () => setSettings(true) : undefined}
                onAgain={() => void answer(job.id)}
                onEdit={() => void edit()}
                onDrop={() => void drop()}
              />
            )}
            {job.example && last?.role === "assistant" && !last.held && !last.question && <Example done={Math.min(3, steps)} onUse={useStep} />}
            {!r.ready && <GetResidentialReady r={r} />}
          </div>
        )}
      </ChatBody>
      <Review open={reviewing} onClose={() => setReviewing(false)} turns={turns} phrase={job?.example ? "access door" : ""} />
      <ResidentialSettings
        r={r}
        open={settings}
        onClose={() => setSettings(false)}
        onCleared={() => {
          setSettings(false);
          fresh();
          toast("Residential was cleared from this device");
        }}
      />
    </>
  );
}

function Start({ r, onPick, onOpen }: { r: ResidentialState; onPick: (i: number) => void; onOpen: (id: string) => void }) {
  const jobs = useLiveQuery(listJobs, []);
  return (
    <div>
      <h2 className="hud-title font-display text-[28px] font-bold uppercase leading-none tracking-tight">Describe the inspection</h2>
      <GetResidentialReady r={r} className="mt-4" />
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
      {!!jobs?.length && (
        <>
          <SectionTitle>Earlier jobs</SectionTitle>
          <div className="card divide-hair overflow-hidden">
            {jobs.map((j) => (
              <div key={j.id} className="flex items-center">
                <button className="row-press min-w-0 flex-1 px-4 py-3 text-left hover:bg-surface2/60" onClick={() => onOpen(j.id)}>
                  <span className="block truncate text-[14px] font-medium">{j.title}</span>
                  <span className="mt-0.5 block text-[12px] text-ink3">{relTime(j.updatedAt)}</span>
                </button>
                <button className="mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink3 hover:text-ink" aria-label={`Delete “${j.title}”`} onClick={() => confirm("Delete this job from this device?") && void deleteJob(j.id)}>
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
