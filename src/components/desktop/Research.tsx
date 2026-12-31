"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import { CircleHelp, Eye, FileText, Image as ImageIcon, Link2, ScanSearch, Trash2 } from "lucide-react";
import { GetReady } from "@/components/GetReady";
import { Answer, SourceLink } from "@/components/intel/Answer";
import { STARTS } from "@/components/intel/Start";
import { Spinner } from "@/components/ui";
import { relTime } from "@/lib/client";
import { db } from "@/lib/db";
import { deleteTalk, listTalks, type TalkTurn } from "@/lib/intel/talks";
import { kickoffOf, openQuestions } from "@/lib/ops/kickoff";
import { termsOf } from "@/lib/quote/ledger";
import type { Proposal } from "@/lib/types";
import { artOf, Drawing, Head, nameOf, Square } from "./Frame";
import { toolHref } from "./Rail";

const KINDS = ["Field questions", "Photo ID", "Customer research"];

export function DeskResearch({
  turns,
  loading,
  missing,
  started,
  freshSince,
  bar,
  box,
  privacy,
  working,
  failed,
  updates,
  wording,
  kind,
  onKind,
  onOpen,
  onAsk,
  site,
}: {
  turns: TalkTurn[];
  loading: boolean;
  missing: boolean;
  /** A conversation is open. */
  started: boolean;
  /** Answers after this moment animate in. */
  freshSince: number | null;
  /** Linked to a proposal, or on its own. */
  bar: ReactNode;
  /** The message box, before the first question. Later it is at the bottom of the window. */
  box: ReactNode;
  /** What is sent, in one line. */
  privacy: ReactNode;
  working: ReactNode;
  failed: ReactNode;
  updates: ReactNode;
  /** The words of an answer that belong in a proposal. */
  wording: ReactNode;
  /** What the message box holds right now: a question, a photo or a company. */
  kind: number;
  onKind: (i: number) => void;
  onOpen: (id: string) => void;
  /** Puts words into the message box. Nothing is sent. */
  onAsk: (text: string) => void;
  /** Only when the rep linked it. */
  site: Proposal | null;
}) {
  // A question and what was answered to it belong in one card.
  const pairs: { q?: TalkTurn; a?: TalkTurn }[] = [];
  for (const t of turns) {
    if (t.role === "user") pairs.push({ q: t });
    else if (pairs.length && !pairs.at(-1)!.a) pairs.at(-1)!.a = t;
    else pairs.push({ a: t });
  }
  const sources = [...new Map(turns.flatMap((t) => t.sources ?? []).map((s) => [s.url, s])).values()];
  const [shut, setShut] = useState(false);
  return (
    <>
      <Head title="Pest Intelligence" detail={bar}>
        {started && (
          <div role="group" aria-label="What to ask" className="psx-choices">
            {KINDS.map((k, i) => (
              <button key={k} type="button" aria-pressed={kind === i} onClick={() => onKind(i)}>
                {k}
              </button>
            ))}
          </div>
        )}
      </Head>
      <div className="psx-columns">
        <div className="psx-stack">
          <GetReady aiOnly />
          {!started && (
            <section className="psx-box psx-pad psx-askbox" aria-label="Ask">
              <h2 className="psx-question !mt-0">{kind === 1 ? "What do you want to know about the photo?" : kind === 2 ? "Which customer?" : "What do you want to know?"}</h2>
              <div className="mt-4">{box}</div>
              {privacy}
              <div role="group" aria-label="What to ask" className="psx-kinds">
                {KINDS.map((k, i) => {
                  const Icon = STARTS[i].icon;
                  return (
                    <button key={k} type="button" aria-pressed={kind === i} onClick={() => onKind(i)}>
                      <Icon size={18} strokeWidth={1.8} aria-hidden />
                      <b>{k}</b>
                      <span>{i === 0 ? `For example: ${STARTS[0].text}` : STARTS[i].text}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          {loading && (
            <p role="status" className="psx-dim flex items-center gap-2.5 py-10">
              <Spinner size={15} /> Opening your question
            </p>
          )}
          {missing && <p className="psx-dim py-10">This conversation is no longer on this device.</p>}
          {pairs.map(({ q, a }, i) => (
            <section key={q?.id ?? a!.id} className="card psx-pad psx-turn" aria-label="Question and answer" {...(i === pairs.length - 1 ? { "data-last-question": "" } : {})}>
              {q && <Question t={q} />}
              {q && a && <hr className="psx-line" />}
              {a && (
                <div data-answer="">
                  <Answer t={a} desk fresh={freshSince != null && new Date(a.at).getTime() >= freshSince} />
                </div>
              )}
            </section>
          ))}
          {working}
          {failed}
          {wording}
          {!started && <Earlier onOpen={onOpen} />}
        </div>
        <div className={clsx("psx-stack", started && "psx-side")}>
          {site && <FieldNotes p={site} onAsk={onAsk} />}
          {sources.length > 0 && (
            <details className="psx-box psx-details">
              <summary>
                Research sources <span className="psx-dim font-normal">{sources.length}</span>
              </summary>
              <div className="pb-4">
                {sources.map((s) => (
                  <SourceLink key={s.url} {...s} />
                ))}
              </div>
            </details>
          )}
          <details className="psx-box psx-details" open={!started !== shut} onToggle={(e) => setShut(e.currentTarget.open !== !started)}>
            <summary>Industry updates</summary>
            <div className="psx-updates pb-4">{updates}</div>
          </details>
        </div>
      </div>
    </>
  );
}

function Question({ t }: { t: TalkTurn }) {
  const files = t.attachments ?? [];
  return (
    <>
      <div className="psx-row !gap-3">
        <Square icon={ScanSearch} hot />
        <div>
          <b className="block">Your question</b>
          <span className="text-[12px] text-ink3">{relTime(t.at)}</span>
        </div>
      </div>
      {files.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {files.map((a, i) =>
            a.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={a.name + i} src={a.thumb} alt={a.name} className="h-24 w-24 rounded-[10px] border border-white/10 object-cover" />
            ) : (
              <span key={a.name + i} className="psx-tag">
                {a.kind === "image" ? <ImageIcon aria-hidden /> : <FileText aria-hidden />} {a.name}
              </span>
            ),
          )}
        </div>
      )}
      <h2 className={clsx("whitespace-pre-wrap", t.text.length > 260 ? "mt-4 text-[15px] leading-relaxed" : "psx-question")}>{t.text.length > 260 ? t.text : `“${t.text}”`}</h2>
    </>
  );
}

/** Every conversation on this device, each with the proposal it belongs to, if any. */
function Earlier({ onOpen }: { onOpen: (id: string) => void }) {
  const talks = useLiveQuery(async () => {
    const all = await listTalks();
    const names = new Map((await db().proposals.bulkGet([...new Set(all.flatMap((t) => (t.proposalId ? [t.proposalId] : [])))])).flatMap((p) => (p ? [[p.id, nameOf(p)] as const] : [])));
    return all.map((t) => ({ t, about: t.proposalId ? (names.get(t.proposalId) ?? "a proposal that was deleted") : null }));
  }, []);
  if (!talks?.length) return null;
  return (
    <section className="psx-box overflow-hidden" aria-label="Earlier questions">
      <h2 className="psx-title px-[var(--psx-pad)] pb-2 pt-[var(--psx-pad)]">Earlier questions</h2>
      {talks.map(({ t, about }) => (
        <div key={t.id} className="flex items-center border-t hairline first-of-type:border-t-0">
          <button type="button" className="min-w-0 flex-1 px-[var(--psx-pad)] py-3.5 text-left hover:bg-white/[0.03]" onClick={() => onOpen(t.id)}>
            <span className="block truncate font-medium">{t.title}</span>
            <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-ink3">
              <span className="shrink-0">{relTime(t.updatedAt)}</span>
              {about && (
                <>
                  <Link2 size={12} className="ml-1.5 shrink-0" aria-hidden />
                  <span className="truncate">Linked to {about}</span>
                </>
              )}
            </span>
          </button>
          <button type="button" className="psx-icon mr-3" aria-label={`Delete “${t.title}”`} onClick={() => confirm("Delete this conversation from this device?") && void deleteTalk(t)}>
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </section>
  );
}

/** What the linked proposal says about the site: what was reported, what was seen, and what nobody has said yet. */
function FieldNotes({ p, onAsk }: { p: Proposal; onAsk: (text: string) => void }) {
  const art = artOf(p);
  const said = termsOf(p).filter((t) => t.kind === "concern" && t.state !== "excluded" && t.text);
  // Seen by the rep: the quote says so, or their own words do.
  const own = (t: (typeof said)[number]) => t.basis === "observed" || /\b(?:I|we)\s+(?:\w+\s+)?(?:found|saw|observed|noted|noticed|counted|measured)\b/i.test(t.source);
  const reported = said.filter((t) => !own(t)).map((t) => t.text!);
  const seen = said.filter(own).map((t) => t.text!);
  const open = openQuestions(kickoffOf(p));
  return (
    <section className="psx-box overflow-hidden" aria-label="Field notes">
      {art && (
        <div className="psx-inset">
          <Drawing src={art} />
        </div>
      )}
      <div className="psx-pad">
        <div className="psx-kicker">Field notes</div>
        <h2 className="psx-title mt-3">{nameOf(p)}</h2>
        <p className="psx-sub !mt-1.5">{reported.length ? reported.join(" ") : "Nobody has reported a problem in this proposal yet."}</p>
        <hr className="psx-line" />
        <h3 className="psx-row">
          <Eye size={17} strokeWidth={1.8} aria-hidden /> <b>Observed</b>
        </h3>
        <p className="psx-dim mt-2.5 text-[13px]">{seen.length ? seen.join(" ") : "No inspection finding is in the proposal yet."}</p>
        <h3 className="psx-row mt-5">
          <CircleHelp size={17} strokeWidth={1.8} className="text-red" aria-hidden /> <b>Still unknown</b>
        </h3>
        {open.length ? (
          <ul className="psx-dim mt-2.5 grid gap-1 text-[13px]">
            {open.slice(0, 3).map((q) => (
              <li key={q.id}>{q.text}</li>
            ))}
            {open.length > 3 && (
              <li>
                <Link href={toolHref(p.id, "handoff")} className="text-red">
                  {open.length - 3} more
                </Link>
              </li>
            )}
          </ul>
        ) : (
          <p className="psx-dim mt-2.5 text-[13px]">Every open question about this site is answered.</p>
        )}
        {said.length > 0 && (
          <button type="button" className="btn-secondary mt-5 w-full" onClick={() => onAsk(`${[...seen, ...reported].join(" ")} What should I ask and check on site before I assume a cause?`)}>
            <ScanSearch size={16} aria-hidden /> Ask about this
          </button>
        )}
        <p className="psx-dim mt-4 text-[12.5px]">These notes stay on this device. “Ask about this” puts them into your question, where you can change them before you send it.</p>
      </div>
    </section>
  );
}
