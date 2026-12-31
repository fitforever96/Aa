"use client";

import clsx from "clsx";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FilePlus2, MapPin, Search } from "lucide-react";
import { useToast } from "@/components/shell/Toast";
import { Badge, Callout, Sheet, Spinner } from "@/components/ui";
import { relTime } from "@/lib/client";
import { FieldProblem, type FieldNote } from "@/lib/field/host";
import { addNotes, noteTargets, startWithNotes, type NoteTarget } from "@/lib/field/notes";

const NEW = "new";
/** More than this is found faster with a search than by scrolling. */
const RECENT = 6;
const NOT_SAVED = "Your notes couldn’t be saved. They are still here. Try again.";

/**
 * The rep's own observations on their way into a proposal: read them once more, choose the proposal, confirm.
 * Nothing is chosen beforehand and nothing is saved before the last button. The text stays here until it is saved.
 */
export function NotesDialog({ note, onDone }: { note: FieldNote; onDone: (saved: boolean) => void }) {
  const toast = useToast();
  const [text, setText] = useState(note.notes);
  const [list, setList] = useState<{ open: NoteTarget[]; closed: string[] } | null>(null);
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A second tap comes before the button has been drawn again.
  const saving = useRef(false);
  const id = useId();

  const read = useCallback(async () => {
    const now = await noteTargets(note.address);
    setList(now);
    setChoice((c) => (c === NEW || now.open.some((t) => t.id === c) ? c : null));
  }, [note.address]);
  useEffect(() => void read().catch(() => setProblem("Your proposals can’t be read right now. Close this and try again.")), [read]);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = list?.open.filter((t) => words.every((w) => `${t.name} ${t.place}`.toLowerCase().includes(w))) ?? [];
  const shown = words.length ? found.slice(0, 20) : found.slice(0, RECENT);
  const chosen = list?.open.find((t) => t.id === choice);
  // What is chosen stays in sight when the search has moved on.
  const rows = chosen && !shown.includes(chosen) ? [chosen, ...shown] : shown;

  const pick = (id: string) => {
    setChoice(id);
    setProblem(null);
  };
  // A warning takes room at the bottom. The row it is about stays in sight.
  const picked = useRef<HTMLLabelElement>(null);
  useEffect(() => {
    picked.current?.scrollIntoView({ block: "nearest" });
  }, [choice, problem]);
  // As tall as what was written, so the list below is seen on a phone too.
  const lines = Math.min(8, Math.max(2, text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 40)), 0)));
  const save = async () => {
    if (saving.current || !text.trim() || !(choice === NEW || chosen)) return;
    saving.current = true;
    setBusy(true);
    setProblem(null);
    const mine: FieldNote = { ...note, notes: text.trim() };
    try {
      const p = chosen ? await addNotes({ to: chosen, note: mine }) : await startWithNotes(mine);
      toast(chosen ? `Notes added to ${chosen.name}. They are in its internal notes.` : `New draft for ${p.customer.name || "this site"}, with your notes in it.`);
      onDone(true);
    } catch (e) {
      setProblem(e instanceof FieldProblem ? e.message : NOT_SAVED);
      saving.current = false;
      setBusy(false);
      await read().catch(() => undefined);
    }
  };

  const row = "flex min-h-[56px] scroll-mb-4 cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-surface2/60 has-[:focus-visible]:bg-surface2";
  const dot = (on: boolean) => <span aria-hidden className={clsx("h-[18px] w-[18px] shrink-0 rounded-full border-2 transition", on ? "border-red bg-red shadow-[inset_0_0_0_3px_rgb(var(--surface))]" : "border-ink3/60")} />;
  return (
    <Sheet
      open
      onClose={() => !saving.current && onDone(false)}
      title="Add your notes to a proposal"
      // What has to be read before the last tap stands right above it, however long the list is.
      footer={
        <div className="space-y-3">
          {problem ? (
            <div role="alert">
              <Callout tone="red">{problem}</Callout>
            </div>
          ) : (
            chosen?.address === "other" && (
              <div role="status">
                <Callout tone="warn" title="This proposal is for another address">
                  Your notes are from {note.address || "another site"}. {chosen.name} is at {chosen.place}. Add them only if that is what you want.
                </Callout>
              </div>
            )
          )}
          <div className="flex items-center justify-end gap-2.5">
            <button className="btn-ghost" disabled={busy} onClick={() => onDone(false)}>
              Cancel
            </button>
            <button className="btn-primary" disabled={busy || !text.trim() || !(choice === NEW || chosen)} onClick={() => void save()}>
              {busy && <Spinner />} {choice === NEW ? "Start the draft" : "Add to internal notes"}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 pb-1">
        <div className="flex gap-3">
          <MapPin size={18} className="mt-0.5 shrink-0 text-red" aria-hidden />
          <div className="min-w-0">
            <div className="break-words text-[15px] font-semibold leading-snug">{note.site || "This site"}</div>
            {note.address && <div className="mt-0.5 break-words text-[13px] leading-snug text-ink2">{note.address}</div>}
          </div>
        </div>
        <div>
          <label htmlFor={`${id}text`} className="field-label">
            What you wrote
          </label>
          <textarea id={`${id}text`} className="input resize-y leading-relaxed" rows={lines} maxLength={8000} value={text} aria-describedby={`${id}hint`} onChange={(e) => setText(e.target.value)} />
          <p id={`${id}hint`} className="mt-1 text-[12px] leading-snug text-ink3">
            It goes to the internal notes, never to the customer. Prices and scope stay as they are.
          </p>
        </div>
        <fieldset disabled={busy}>
          <legend className="field-label">Which proposal?</legend>
          {(list?.open.length ?? 0) > RECENT && (
            <div className="relative mb-2">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink3" aria-hidden />
              <input type="search" className="input pl-9" placeholder="Customer or street" aria-label="Find a proposal" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          )}
          <div className="divide-hair overflow-hidden rounded-xl border hairline">
            <label ref={choice === NEW ? picked : undefined} className={row}>
              <input type="radio" name={id} className="sr-only" checked={choice === NEW} onChange={() => pick(NEW)} />
              {dot(choice === NEW)}
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold leading-snug">New proposal for this site</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-ink3">A draft with the name and the address, and nothing else</span>
              </span>
              <FilePlus2 size={18} className="shrink-0 text-ink3" aria-hidden />
            </label>
            {rows.map((t) => (
              <label key={t.id} ref={choice === t.id ? picked : undefined} className={row}>
                <input type="radio" name={id} className="sr-only" checked={choice === t.id} onChange={() => pick(t.id)} />
                {dot(choice === t.id)}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold leading-snug">{t.name}</span>
                  <span className="mt-0.5 block truncate text-[12.5px] leading-snug text-ink3">
                    {t.place} · {relTime(t.updated)}
                  </span>
                </span>
                {t.address === "same" && <Badge tone="ok">This address</Badge>}
              </label>
            ))}
            {!list && !problem && (
              <p role="status" className="flex items-center gap-2.5 px-3.5 py-3.5 text-[13.5px] text-ink2">
                <Spinner size={15} className="text-red" /> Reading your proposals
              </p>
            )}
            {!!words.length && !found.length && <p className="px-3.5 py-3.5 text-[13.5px] text-ink2">No open proposal matches. Try the customer’s name or the street.</p>}
          </div>
          {!words.length && found.length > RECENT && <p className="mt-1.5 text-[12px] text-ink3">The last ones you changed. Search for the other {found.length - RECENT}.</p>}
          {list?.closed.map((why) => (
            <p key={why} className="mt-2 text-[12.5px] leading-snug text-ink2">
              {why}
            </p>
          ))}
        </fieldset>
      </div>
    </Sheet>
  );
}
