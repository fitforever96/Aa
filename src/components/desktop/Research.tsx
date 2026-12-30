"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronDown, CircleHelp, Eye, FileText, Image as ImageIcon, PencilLine, Plus, ScanSearch, Trash2, type LucideIcon } from "lucide-react";
import { GetReady } from "@/components/GetReady";
import { Answer, SourceLink } from "@/components/intel/Answer";
import { Spinner } from "@/components/ui";
import { relTime } from "@/lib/client";
import { deleteTalk, listTalks, type TalkTurn } from "@/lib/intel/talks";
import { kickoffOf, openQuestions } from "@/lib/ops/kickoff";
import { termsOf } from "@/lib/quote/ledger";
import type { Proposal } from "@/lib/types";
import { artOf, Drawing, Head, nameOf, Square } from "./Frame";
import { toolHref } from "./Rail";

const KINDS = ["Field questions", "Photo ID", "Customer research"];
const placeOf = (p: Proposal) => (p.property.name && p.property.name !== nameOf(p) ? p.property.name : [p.property.address.city, p.property.address.state].filter(Boolean).join(", "));

export function DeskResearch({
  turns,
  loading,
  missing,
  started,
  freshSince,
  working,
  failed,
  updates,
  wording,
  starts,
  onPick,
  onOpen,
  kind,
  onKind,
  onAsk,
  site,
  sites,
  onSite,
}: {
  turns: TalkTurn[];
  loading: boolean;
  missing: boolean;
  /** A conversation is open. */
  started: boolean;
  /** Answers after this moment animate in. */
  freshSince: number | null;
  working: ReactNode;
  failed: ReactNode;
  updates: ReactNode;
  /** The part of an answer that belongs in a proposal. */
  wording: ReactNode;
  starts: { icon: LucideIcon; title: string; text: string }[];
  onPick: (i: number) => void;
  onOpen: (id: string) => void;
  /** What the message box holds right now: a question, a photo or a company. */
  kind: number;
  onKind: (i: number) => void;
  /** Puts words into the message box. Nothing is sent. */
  onAsk: (text: string) => void;
  site: Proposal | undefined;
  sites: Proposal[];
  onSite: (id: string) => void;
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
      <Head title="Pest Intelligence" detail={site ? [nameOf(site), placeOf(site)].filter(Boolean).join(" / ") : "Questions, photos, customers and industry news"}>
        <div role="group" aria-label="What to ask" className="psx-choices">
          {KINDS.map((k, i) => (
            <button key={k} type="button" aria-pressed={kind === i} onClick={() => onKind(i)}>
              {k}
            </button>
          ))}
        </div>
      </Head>
      <div className="psx-columns">
        <div className="psx-stack">
          <GetReady aiOnly />
          {!started && <Begin starts={starts} onPick={onPick} />}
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
              {a && <Answer t={a} desk fresh={freshSince != null && new Date(a.at).getTime() >= freshSince} />}
            </section>
          ))}
          {working}
          {failed}
          {wording}
          {!started && <Earlier onOpen={onOpen} />}
        </div>
        <div className={clsx("psx-stack", started && "psx-side")}>
          {site && <FieldNotes p={site} sites={sites} onSite={onSite} onAsk={onAsk} />}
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

function Begin({ starts, onPick }: { starts: { icon: LucideIcon; title: string; text: string }[]; onPick: (i: number) => void }) {
  return (
    <section className="psx-box psx-pad" aria-label="Start">
      <div className="psx-row !gap-3">
        <Square icon={ScanSearch} hot />
        <div>
          <b className="block">Ask on site</b>
          <span className="text-[12px] text-ink3">Every answer shows where it comes from</span>
        </div>
      </div>
      <h2 className="psx-question">What do you want to know?</h2>
      <hr className="psx-line" />
      <div className="psx-kicker">Start the conversation</div>
      <ol className="psx-list psx-starts">
        {starts.map((s, i) => (
          <li key={s.title}>
            <button type="button" onClick={() => onPick(i)}>
              <span className="psx-no num" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
              <span className="min-w-0">
                <b className="block">{s.title}</b>
                <span className="psx-dim">{s.text}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Earlier({ onOpen }: { onOpen: (id: string) => void }) {
  const talks = useLiveQuery(listTalks, []);
  if (!talks?.length) return null;
  return (
    <section className="psx-box overflow-hidden" aria-label="Earlier questions">
      <h2 className="psx-title px-[var(--psx-pad)] pb-2 pt-[var(--psx-pad)]">Earlier questions</h2>
      {talks.map((t) => (
        <div key={t.id} className="flex items-center border-t hairline first-of-type:border-t-0">
          <button type="button" className="min-w-0 flex-1 px-[var(--psx-pad)] py-3.5 text-left hover:bg-white/[0.03]" onClick={() => onOpen(t.id)}>
            <span className="block truncate font-medium">{t.title}</span>
            <span className="mt-0.5 block text-[12px] text-ink3">{relTime(t.updatedAt)}</span>
          </button>
          <button type="button" className="psx-icon mr-3" aria-label={`Delete “${t.title}”`} onClick={() => confirm("Delete this conversation from this device?") && void deleteTalk(t)}>
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </section>
  );
}

/** Words from an answer that belong in a proposal. They can be changed first, and are never added without the rep. */
export function Wording({ text, site }: { text: string; site: Proposal | undefined }) {
  const [words, setWords] = useState(text);
  const box = useRef<HTMLTextAreaElement>(null);
  const say = words.trim();
  return (
    <section className="psx-box psx-pad" aria-label="Proposal wording">
      <div className="psx-spread">
        <h2 className="psx-title">Proposal wording</h2>
        <span className="psx-tag">For review</span>
      </div>
      <textarea ref={box} className="psx-say mt-5 [field-sizing:content]" aria-label="Proposal wording" rows={Math.max(2, Math.ceil(words.length / 74))} value={words} onChange={(e) => setWords(e.target.value)} />
      <div className="psx-row psx-wrap mt-5 !gap-4">
        {site && (
          <Link href={say ? `/compose?id=${site.id}&q=${encodeURIComponent(`Add this to the proposal: ${say}`)}` : "#"} aria-disabled={!say} className="btn-primary">
            <Plus size={16} aria-hidden /> Use in proposal
          </Link>
        )}
        <Link href={say ? `/compose?q=${encodeURIComponent(say)}` : "/compose"} className="btn-secondary">
          Start a proposal with this
        </Link>
        <button
          type="button"
          className="psx-link"
          onClick={() => {
            box.current?.focus();
            box.current?.setSelectionRange(words.length, words.length);
          }}
        >
          <PencilLine strokeWidth={1.8} aria-hidden /> Edit wording
        </button>
      </div>
      {site && <p className="psx-dim mt-4 text-[12.5px]">It goes into the message box of {nameOf(site)}. Nothing changes until you send it there.</p>}
    </section>
  );
}

/** What the open proposal says about the site: what was reported, what was seen, and what nobody has said yet. */
function FieldNotes({ p, sites, onSite, onAsk }: { p: Proposal; sites: Proposal[]; onSite: (id: string) => void; onAsk: (text: string) => void }) {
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
        <div className="psx-pick mt-3">
          <h2 className="psx-title">{nameOf(p)}</h2>
          {sites.length > 1 && (
            <>
              <ChevronDown size={16} aria-hidden />
              <select aria-label="Which proposal" value={p.id} onChange={(e) => onSite(e.target.value)}>
                {sites.slice(0, 40).map((s) => (
                  <option key={s.id} value={s.id}>
                    {nameOf(s)}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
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
        <p className="psx-dim mt-4 text-[12.5px]">These notes stay on this device. Only what you send as a question goes out.</p>
      </div>
    </section>
  );
}
