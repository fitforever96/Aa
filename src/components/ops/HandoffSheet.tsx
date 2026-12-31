"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import clsx from "clsx";
import { ArrowLeft, CheckCircle2, ChevronDown, CircleHelp, Copy, FileDown, Plus, RotateCcw, X } from "lucide-react";
import { Collapse } from "@/components/motion";
import { Badge, Callout, Card, SectionTitle, Segmented, Sheet, Spinner, TypedInput } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { approvalState } from "@/lib/actions";
import { safeFileName, shareOrDownload } from "@/lib/client";
import { uid } from "@/lib/ids";
import { emailKey, kickoffEmail } from "@/lib/ops/email";
import { kickoffOf, openQuestions, type Kickoff } from "@/lib/ops/kickoff";
import { kickoffModel, kickoffPdf } from "@/lib/ops/print";
import { baseOf, cancelSale, confirmSale, emptyHandoff, handoffState, mapsForBranch, releasedChanges, releaseHandoff, workChanges, type HandoffState } from "@/lib/ops/store";
import { mapsOf } from "@/lib/maps/read";
import { understood, understoodStrip } from "@/lib/quote/understood";
import type { HandoffRecord, Proposal } from "@/lib/types";
import type { StepProps } from "@/components/proposal/types";
import { DeskHandoff } from "@/components/desktop/Handoff";
import { keep, useHost } from "@/components/desktop/keep";
import { KickoffView } from "./KickoffView";
import { TechnicianMap } from "./TechnicianMap";

type View = "sheet" | "sale" | "release" | "undo";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const TITLE: Record<Exclude<View, "sheet">, string> = { sale: "Record the sale", release: "Release to the branch", undo: "Remove the sale record" };

/**
 * Operations handoff: the kickoff sheet and email for the branch, made from the accepted quote.
 * It can be read before the sale. Nothing is sent, scheduled or ordered from here.
 */
export function HandoffSheet({ proposal: p, update, commit, held, start = "sheet", desk, onClose }: Pick<StepProps, "proposal" | "update" | "commit"> & { /** A page of its own in the desktop look, instead of a panel over the screen. */ desk?: boolean; /** Why a sale or a release can't be recorded right now. */ held: string | null; start?: View; onClose: () => void }) {
  const toast = useToast();
  const [view, setView] = useState<View>(start === "sale" && p.sold ? "sheet" : start);
  const [tab, setTab] = useState<"sheet" | "email">("sheet");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState<"save" | "print" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const deskNow = useRef(desk);
  deskNow.current = desk;
  const hosts = [useHost(), useHost()];
  useEffect(() => {
    if (deskNow.current) window.scrollTo({ top: 0 });
    else top.current?.scrollIntoView({ block: "start" });
    setSure(false);
    setProblem(null);
  }, [view]);

  const state = handoffState(p);
  // The branch works with the maps that were sold. They are read from the saved copy of the sale.
  const sold = useLiveQuery(() => mapsForBranch(p), [p.id, p.sold?.versionId]);
  const maps = useMemo(() => (p.sold ? (sold ?? []) : mapsOf(p)), [p, sold]);
  const k = useMemo(() => kickoffOf(p, maps), [p, maps]);
  const open = openQuestions(k).length;
  const base = useLiveQuery(async () => (await baseOf(p)) ?? null, [p.id, p.sold?.versionId, p.handoff?.released?.versionId]);
  const change = useMemo(() => (state === "amended" && base ? workChanges(base.proposal, p) : null), [state, base, p]);
  // The branch reads what is different from the sheet it had, before the release and on the released sheet.
  const changed = state === "released" ? releasedChanges(p) : change && base ? { version: base.version, changes: change.work } : null;
  const email = p.handoff?.email ?? kickoffEmail(p, k, state, changed?.changes);
  const edit = (fn: (h: HandoffRecord) => void) =>
    update((d) => {
      d.handoff ??= emptyHandoff();
      fn(d.handoff);
    });

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied. Nothing was sent.`, "ok");
    } catch {
      toast("Couldn’t copy. Select the text and copy it by hand.", "warn");
    }
  };
  const print = async () => {
    setBusy("print");
    try {
      const blob = await kickoffPdf(kickoffModel(p, state, changed, undefined, maps));
      const r = await shareOrDownload(blob, `${safeFileName(`INTERNAL ${k.customer} kickoff v${k.version}`)}.pdf`, `Kickoff sheet, ${k.customer}`);
      if (r === "downloaded") toast("The kickoff sheet was downloaded.", "ok");
    } catch (e) {
      toast(e instanceof Error ? `The sheet couldn’t be made: ${e.message}` : "The sheet couldn’t be made", "error");
    } finally {
      setBusy(null);
    }
  };
  const act = async (run: (id: string) => Promise<Proposal>, done: string) => {
    setBusy("save");
    setProblem(null);
    try {
      await commit(() => run(p.id));
      toast(done, "ok");
      setView("sheet");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That couldn’t be saved. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const share = (cls: string) =>
    tab === "email" ? (
      <button className={`${cls} flex-1 !px-3`} onClick={() => void copy(email.body, "Email")}>
        <Copy size={16} /> Copy email
      </button>
    ) : (
      <button className={`${cls} flex-1 !px-3`} disabled={busy === "print"} onClick={() => void print()}>
        {busy === "print" ? <Spinner size={16} /> : <FileDown size={16} />} {state === "released" ? "Share the sheet" : "Share draft"}
      </button>
    );
  // A first release only starts what was sold. A changed deal needs the customer's word again.
  const needsWord = view !== "release" || state === "amended";
  const footer =
    view === "sheet" ? (
      <div className="flex gap-2">
        {share(state === "released" ? "btn-primary" : "btn-secondary")}
        {state !== "released" && (
          <button className="btn-primary flex-1 !px-3" disabled={!!held} onClick={() => setView(state === "preview" ? "sale" : "release")}>
            {state === "preview" ? "Record sale" : `Release version ${k.version}`}
          </button>
        )}
      </div>
    ) : (
      <div className="flex gap-2">
        <button className="btn-secondary flex-1 !px-3" disabled={busy === "save"} onClick={() => setView("sheet")}>
          Cancel
        </button>
        <button
          className="btn-primary flex-1 !px-3"
          disabled={busy === "save" || (needsWord && !sure) || (view !== "undo" && !!held)}
          onClick={() => void (view === "sale" ? act(confirmSale, `Sale recorded for version ${k.version}.`) : view === "release" ? act(releaseHandoff, `Version ${k.version} is released. Share the sheet or copy the email.`) : act(cancelSale, "The sale record was removed."))}
        >
          {busy === "save" && <Spinner size={16} />} {view === "sale" ? "Record sale" : view === "release" ? `Release version ${k.version}` : "Remove the record"}
        </button>
      </div>
    );

  const decision = (
    <div className="space-y-4">
      {view === "sale" && <Accepted p={p} k={k} />}
      {view === "release" && (
        <>
          {state === "amended" ? (
            <Changes change={change} base={base} />
          ) : (
            <p className="text-[14.5px] leading-relaxed text-ink2">
              Version {k.version} was sold on {day(p.sold!.at)} and has not changed since. Releasing it marks the sheet and the email as final. The app doesn’t send, schedule or order anything.
            </p>
          )}
          {open > 0 && (
            <Callout tone="warn" title={`${open} ${open === 1 ? "question is" : "questions are"} still open`}>
              They stay on the sheet and in the email as open points for the branch.
            </Callout>
          )}
        </>
      )}
      {view === "undo" && (
        <p className="text-[14.5px] leading-relaxed text-ink2">
          The proposal goes back to {approvalState(p) === "current" ? "approved" : "a draft"} and the handoff becomes a preview again. The saved copy of version {p.sold?.version} stays in the version history. Tell the branch yourself if they already have the sheet.
        </p>
      )}
      {needsWord && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border hairline px-4 py-3.5">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--red))]" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          <span>
            <span className="block text-[14px] font-semibold leading-snug">{view === "sale" ? `The customer accepted version ${k.version}, and I’m authorized to record the sale.` : view === "release" ? "The customer agreed to these changes, and I’m authorized to release them." : "This version was not sold."}</span>
            {view !== "undo" && <span className="mt-1 block text-[12.5px] leading-snug text-ink3">The app has no sign-in, so this is your word, not a verified approval.</span>}
          </span>
        </label>
      )}
    </div>
  );
  const where = <Where p={p} k={k} state={state} change={change} base={base} />;
  const waits = held && state !== "released" && <Callout tone="warn">{held}</Callout>;
  const tabs = (
    <Segmented
      value={tab}
      onChange={setTab}
      options={[
        { value: "sheet", label: "Kickoff sheet" },
        { value: "email", label: "Email" },
      ]}
    />
  );
  const [questions, keptQuestions] = keep(hosts[0], view === "sheet" && (desk || tab === "sheet") && <Questions k={k} answers={p.handoff?.answers ?? {}} edit={edit} desk={desk} />);
  const [mail, keptMail] = keep(hosts[1], view === "sheet" && tab === "email" && <Email p={p} email={email} edited={!!p.handoff?.email} edit={edit} onCopySubject={() => void copy(email.subject, "Subject")} />);
  const kept = (
    <>
      {keptQuestions}
      {keptMail}
    </>
  );
  const map = <TechnicianMap p={p} maps={maps} desk={desk} />;
  const past = <Past p={p} />;
  const wrong = p.sold && (
    <button className="min-h-[40px] text-[13px] font-medium text-ink3 hover:text-ink" onClick={() => setView("undo")}>
      The sale was recorded by mistake
    </button>
  );
  const failed = problem && (
    <div role="alert" className="mb-4">
      <Callout tone="warn">{problem}</Callout>
    </div>
  );
  if (desk)
    return (
      <>
        <DeskHandoff p={p} k={k} title={view === "sheet" ? null : TITLE[view]} failed={failed} decision={view === "sheet" ? null : decision} footer={footer} where={where} waits={waits} map={map} questions={questions} tabs={tabs} sheet={tab === "sheet" ? <KickoffView k={k} /> : mail} past={past} wrong={wrong} onBack={view === "sheet" ? onClose : () => setView("sheet")} />
        {kept}
      </>
    );

  return (
    <>
      <Sheet
        open
        side
        wide
        tall
        onClose={onClose}
        footer={footer}
        title={
          view === "sheet" ? (
            <span className="flex items-center gap-2.5">
              Operations handoff <Badge className="max-[359px]:hidden">Internal</Badge>
            </span>
          ) : (
            <button className="-ml-2 flex min-h-[40px] items-center gap-2 rounded-full px-2 hover:bg-surface2" onClick={() => setView("sheet")}>
              <ArrowLeft size={18} /> {TITLE[view]}
            </button>
          )
        }
      >
        <div ref={top} className="scroll-mt-4" />
        {failed}
        {view === "sheet" ? (
          <div className="space-y-4">
            {where}
            {waits}
            {map}
            {tabs}
            {tab === "sheet" ? (
              <>
                {questions}
                <KickoffView k={k} />
              </>
            ) : (
              mail
            )}
            {past}
            {wrong}
          </div>
        ) : (
          decision
        )}
      </Sheet>
      {kept}
    </>
  );
}

type Change = { work: string[]; price: boolean } | null;
type Base = { version: number; released: boolean } | null | undefined;

/** Where the handoff stands, in one card. */
function Where({ p, k, state, change, base }: { p: Proposal; k: Kickoff; state: HandoffState; change: Change; base: Base }) {
  const say = {
    preview:
      p.status === "active"
        ? { tag: "No sale recorded", tone: "warn", head: "Which version was sold?", text: "This account is marked active, but no version of the quote is on record as sold. Record the sale to release a handoff." }
        : { tag: "Preview, not sold", tone: "warn", head: "The customer has not accepted this yet", text: "Read it now and answer what you can. The branch gets nothing until you record the sale and share it yourself." },
    sold: { tag: "Sold, not released", tone: "info", head: `Version ${k.version} is sold and ready to release`, text: `Sold on ${p.sold ? day(p.sold.at) : ""}.` },
    amended: { tag: "Changed since the sale", tone: "warn", head: change && !change.work.length ? "The work is the same" : `Version ${k.version} changes the work`, text: "" },
    released: { tag: "Released", tone: "ok", head: `Version ${k.version} is final for the branch`, text: `Released on ${p.handoff?.released ? day(p.handoff.released.at) : ""}. The app doesn’t send it. Share the sheet or copy the email.` },
  }[state] as { tag: string; tone: "warn" | "info" | "ok"; head: string; text: string };
  return (
    <Card hud>
      <Badge tone={say.tone}>{say.tag}</Badge>
      <p className="mt-2 text-[16px] font-semibold leading-snug" data-testid="handoff-state">
        {say.head}
      </p>
      {say.text && <p className="mt-1 text-[13.5px] leading-snug text-ink2">{say.text}</p>}
      {state === "amended" && <Changes change={change} base={base} />}
    </Card>
  );
}

function Changes({ change, base }: { change: Change; base: Base }) {
  if (base === null) return <p className="mt-1.5 text-[13.5px] leading-snug text-ink2">The saved copy of the sold version is not on this device, so the changes can’t be listed.</p>;
  if (!change || !base) return <Spinner />;
  return (
    <div className="mt-1.5 text-[13.5px] leading-snug text-ink2">
      <p>{change.work.length ? `Compared with version ${base.version}, which ${base.released ? "the branch works from" : "was sold"}:` : `Only commercial terms changed since version ${base.version}. The branch has nothing new to do.`}</p>
      {change.work.length > 0 && (
        <ul className="mt-2 space-y-1.5 text-ink" data-testid="work-changes">
          {change.work.map((x) => (
            <li key={x} className="flex gap-2">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-red" aria-hidden />
              {x}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What is still unknown. The app never fills these in. */
function Questions({ k, answers, edit, desk }: { k: Kickoff; answers: Record<string, string>; edit: (fn: (h: HandoffRecord) => void) => void; /** Part of the desktop's first-visit card. */ desk?: boolean }) {
  const [shown, setShown] = useState(!!desk);
  // On the desktop page they are always in view, and stay so when the window gets narrower.
  useEffect(() => {
    if (desk) setShown(true);
  }, [desk]);
  const [next, setNext] = useState("");
  const open = openQuestions(k).length;
  const add = () => {
    if (!next.trim()) return;
    edit((h) => void h.extra.push({ id: uid("q"), text: next.trim().replace(/\?*$/, "?") }));
    setNext("");
  };
  const form = (
    <>
      <ul className="space-y-3.5">
        {k.questions.map((q) => (
          <li key={q.id}>
            <div className="flex items-start gap-2">
              {q.answer ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" aria-label="Answered" /> : <CircleHelp size={16} className="mt-0.5 shrink-0 text-warn" aria-label="Open" />}
              <label htmlFor={`q-${q.id}`} className="min-w-0 flex-1 text-[14px] font-medium leading-snug">
                {q.text}
              </label>
              {q.own && (
                <button className="-my-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink3 hover:bg-surface2 hover:text-ink" aria-label={`Remove the question: ${q.text}`} onClick={() => edit((h) => void ((h.extra = h.extra.filter((x) => x.id !== q.id)), delete h.answers[q.id]))}>
                  <X size={15} />
                </button>
              )}
            </div>
            <TypedInput id={`q-${q.id}`} className="input mt-1.5" placeholder="Not known yet" value={answers[q.id] ?? ""} onChange={(v) => edit((h) => void (v.trim() ? (h.answers[q.id] = v) : delete h.answers[q.id]))} />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2 border-t hairline pt-4">
        <input className="input min-w-0 flex-1" aria-label="Another question for the branch" placeholder="Add a question for the branch" value={next} onChange={(e) => setNext(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <button className="btn-secondary !px-3.5" disabled={!next.trim()} onClick={add} aria-label="Add the question">
          <Plus size={17} />
        </button>
      </div>
    </>
  );
  if (desk) return form;
  return (
    <Card pad={false} className={clsx("overflow-hidden", open > 0 && "border-warn/40")}>
      <button className="flex w-full items-center gap-3 px-4 py-3.5 text-left" aria-expanded={shown} onClick={() => setShown(!shown)}>
        {open ? <CircleHelp size={20} className="shrink-0 text-warn" /> : <CheckCircle2 size={20} className="shrink-0 text-ok" />}
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold">{open ? `${open} open ${open === 1 ? "question" : "questions"}` : "Every question is answered"}</span>
          <span className="block text-[12.5px] leading-snug text-ink3">{open ? "The quote doesn’t say. Answer what you know, and the rest goes to the branch." : "Your answers are on the sheet and in the email."}</span>
        </span>
        <ChevronDown size={17} className={clsx("shrink-0 text-ink3 transition-transform duration-300", shown && "rotate-180")} />
      </button>
      <Collapse open={shown}>
        <div className="border-t hairline px-4 py-4">{form}</div>
      </Collapse>
    </Card>
  );
}

function Email({ p, email, edited, edit, onCopySubject }: { p: Proposal; email: { subject: string; body: string; key?: string }; edited: boolean; edit: (fn: (h: HandoffRecord) => void) => void; onCopySubject: () => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [email.body]);
  const old = edited && email.key !== emailKey(p);
  // An email written for an earlier version stays marked as such until it is started over.
  const set = (part: Partial<{ subject: string; body: string }>) => edit((h) => void (h.email = { subject: email.subject, body: email.body, ...part, key: old ? email.key! : emailKey(p) }));
  return (
    <div className="space-y-3">
      {old && (
        <Callout tone="warn" title="Written before the latest changes">
          <p>You edited this email for an earlier version of the handoff. Check it, or start over from the quote.</p>
        </Callout>
      )}
      <div>
        <label htmlFor="kick-subject" className="field-label">
          Subject
        </label>
        <div className="flex gap-2">
          <TypedInput id="kick-subject" className="input min-w-0 flex-1" value={email.subject} onChange={(subject) => set({ subject })} />
          <button className="btn-secondary !px-3.5" onClick={onCopySubject} aria-label="Copy the subject">
            <Copy size={16} />
          </button>
        </div>
      </div>
      <div>
        <label htmlFor="kick-body" className="field-label">
          Message
        </label>
        <textarea ref={area} id="kick-body" className="input min-h-[240px] resize-none leading-relaxed" value={email.body} onChange={(e) => set({ body: e.target.value })} />
      </div>
      <p className="text-[12.5px] leading-snug text-ink3">
        {edited ? "Edited by you. " : "Written from the quote. "}It has no prices, costs or negotiation notes. The app doesn’t send it.
        {edited && (
          <button className="ml-1 inline-flex items-center gap-1 font-medium text-red" onClick={() => edit((h) => void (h.email = null))}>
            <RotateCcw size={12} /> Start over from the quote
          </button>
        )}
      </p>
    </div>
  );
}

/** What the rep is about to put on record. */
function Accepted({ p, k }: { p: Proposal; k: Kickoff }) {
  const items = understoodStrip(understood(p));
  const approval = approvalState(p);
  return (
    <>
      <Card hud>
        <div className="hud-eyebrow mb-1.5">Version {k.version} of the quote</div>
        <p className="text-[16px] font-semibold leading-snug">{k.where}</p>
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {items.map((i) => (
            <li key={i.id} className="rounded-full border hairline-strong px-2.5 py-1 text-[12.5px]">
              {i.label}
            </li>
          ))}
        </ul>
      </Card>
      <p className="text-[14px] leading-relaxed text-ink2">
        This version is kept unchanged as what was sold. Anything you edit later is an amendment, and the branch keeps working from the last sheet you released.
        {approval !== "current" && ` ${approval === "superseded" ? "The approval on record is for an earlier version." : "This version has no approval on record."}`}
      </p>
    </>
  );
}

/** Earlier releases, newest first. */
function Past({ p }: { p: Proposal }) {
  const past = [...(p.handoff?.history ?? [])].reverse();
  if (!past.length) return null;
  return (
    <div>
      <SectionTitle>Release history</SectionTitle>
      <ul className="card divide-hair overflow-hidden">
        {past.map((h, i) => (
          <li key={i} className="px-4 py-3 text-[13px] leading-snug">
            <div className="font-semibold">
              Version {h.version} · {day(h.at)}
            </div>
            <div className="mt-0.5 text-ink2">{h.changes.length ? h.changes.join(" ") : "First release."}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
