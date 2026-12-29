"use client";

import { useEffect, useState } from "react";
import { Callout, Card, Sheet, Spinner, TextArea, TextField } from "@/components/ui";
import { ClaudeFix } from "@/components/ClaudeFix";
import { useToast } from "@/components/shell/Toast";
import { asFault, type Fault } from "@/lib/ai/meta";
import { db, getSettings } from "@/lib/db";
import { cleanStyle, isEmpty, learnStyle } from "@/lib/style";
import type { KnowledgeDoc, StyleNotes } from "@/lib/types";
import { useAI } from "@/lib/client";

const FIELDS = [
  ["outline", "The order", "One part per line"],
  ["sentences", "Sentences you come back to", "Blanks stand in [brackets]"],
  ["look", "The look", "One note per line"],
] as const;

/**
 * What Claude picked up from a finished proposal. The rep reads and edits it, and only then is it used.
 * `text` is read once. For a proposal made in the app only the notes are kept, never its text.
 */
export function StyleNotesSheet({ doc, text, onClose }: { doc: KnowledgeDoc; text: string; onClose: () => void }) {
  const AI = useAI().name;
  const toast = useToast();
  const [s, setS] = useState<StyleNotes | null>(doc.style ?? null);
  const [fault, setFault] = useState<Fault | null>(null);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (doc.style && !run) return;
    const stop = new AbortController();
    setFault(null);
    getSettings()
      .then((x) => learnStyle(text, doc.look ?? "", x, stop.signal))
      .then(setS)
      .catch((e) => !stop.signal.aborted && setFault(asFault(e)));
    return () => stop.abort();
    // Read once when it opens, and again only on request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  const save = async (on: boolean) => {
    if (!s) return;
    const lines = (x: string[]) => x.map((l) => l.trim()).filter(Boolean);
    // The rep's own edits are held to the same rule: a style never carries a customer's facts.
    const clean = cleanStyle({ ...s, outline: lines(s.outline), sentences: lines(s.sentences), look: lines(s.look) }, text);
    await db().knowledge.put({ ...((await db().knowledge.get(doc.id)) ?? doc), style: { ...clean, on, at: new Date().toISOString() } });
    const lost = s.outline.length + s.sentences.length + s.look.length > clean.outline.length + clean.sentences.length + clean.look.length;
    toast(on ? (lost ? "Saved. Lines with a name, a number or a promise were left out." : `Saved. ${AI} follows it for jobs like this one.`) : "Turned off. Nothing uses it.", "ok");
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Style reference"
      footer={
        s && !isEmpty(s) ? (
          <div className="flex gap-2.5">
            <button className="btn-secondary flex-1" onClick={() => (doc.style?.on ? void save(false) : onClose())}>
              {doc.style?.on ? "Stop using it" : "Not now"}
            </button>
            <button className="btn-primary flex-1" onClick={() => void save(true)}>
              {doc.style?.on ? "Save" : "Use this style"}
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <p className="text-[13.5px] leading-snug text-ink3">This is how the proposal is built and written. Names, prices, counts and promises of that customer are left out. Change anything you like.</p>
        {fault ? (
          <Callout tone="red" title={fault.message}>
            {fault.action}
            <ClaudeFix kind={fault.kind} onConnected={() => setRun((n) => n + 1)} />
            <button className="btn-secondary btn-sm mt-3" onClick={() => setRun((n) => n + 1)}>
              Try again
            </button>
          </Callout>
        ) : !s ? (
          <div className="flex items-center gap-3 py-6 text-[14px] text-ink2" role="status">
            <Spinner /> {AI} is reading how it’s written
          </div>
        ) : isEmpty(s) ? (
          <Callout title="Nothing to go by">There isn’t enough text in it to learn a style from.</Callout>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="For this kind of site" value={s.industry} onChange={(industry) => setS({ ...s, industry })} />
              <TextField label="For this kind of work" value={s.job} onChange={(job) => setS({ ...s, job })} />
            </div>
            {!s.industry.trim() && !s.job.trim() && <p className="-mt-1 text-[12.5px] text-warn">With both empty, it is used for every new proposal.</p>}
            {FIELDS.map(([k, label, hint]) => (
              <TextArea key={k} label={label} hint={hint} rows={Math.min(9, Math.max(3, s[k].length + 1))} value={s[k].join("\n")} onChange={(v) => setS({ ...s, [k]: v.split("\n") })} />
            ))}
            <TextArea label="The pace" rows={2} value={s.pacing} onChange={(pacing) => setS({ ...s, pacing })} />
            {doc.look && (
              <Card>
                <p className="text-[13px] text-ink3">The document itself: {doc.look}.</p>
              </Card>
            )}
            <button className="btn-ghost btn-sm" onClick={() => (setS(null), setRun((n) => n + 1))}>
              Read it again
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
