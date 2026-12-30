"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Select, Sheet, TextArea, TextField } from "@/components/ui";
import { amounts, compare, singleBlock, termLines, type Delta } from "@/lib/residential/checks";
import type { Turn } from "@/lib/residential/store";
import { KIND_NAME } from "@/lib/residential/text";

const PASTE = "paste", NONE = "none";
const PARTS = ["Original quote", "Revised quote", "Work order"] as const;

/** Compares the exact replies of a job: figures, lines, a phrase and the format. It runs on this device only. */
export function Review({ open, onClose, turns, phrase = "" }: { open: boolean; onClose: () => void; turns: Turn[]; phrase?: string }) {
  const replies = useMemo(() => turns.filter((t) => t.role === "assistant" && !t.held && !t.question), [turns]);
  const [picked, setPicked] = useState<string[]>([NONE, NONE, NONE]);
  const [pasted, setPasted] = useState(["", "", ""]);
  const [term, setTerm] = useState(phrase);
  useEffect(() => {
    if (!open) return;
    const quotes = replies.filter((t) => t.kind === "proposal"), order = replies.findLast((t) => t.kind === "workOrder");
    setPicked([quotes.at(-2)?.id ?? quotes[0]?.id ?? PASTE, quotes.length > 1 ? quotes.at(-1)!.id : PASTE, order?.id ?? NONE]);
    setTerm(phrase);
  }, [open, replies, phrase]);
  const options = [...replies.map((t, i) => ({ value: t.id, label: `Reply ${i + 1} · ${KIND_NAME[t.kind ?? "general"]}` })), { value: PASTE, label: "Paste a reply" }];
  const texts = picked.map((p, i) => (p === PASTE ? pasted[i] : (replies.find((t) => t.id === p)?.text ?? "")));
  const [before, after] = texts;
  const result = useMemo<{ delta: Delta[]; was: string[]; is: string[] } | { problem: string } | null>(() => {
    if (!before.trim() || !after.trim()) return null;
    try {
      return { delta: compare(before, after), was: amounts(before), is: amounts(after) };
    } catch {
      return { problem: "Use shorter replies, up to 500 lines per quote." };
    }
  }, [before, after]);
  const h = "hud-section mb-2 mt-5";
  return (
    <Sheet open={open} onClose={onClose} title="Review changes" wide side>
      <p className="text-[13.5px] leading-snug text-ink2">Compares Claude’s exact replies on this device. Nothing is sent.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {PARTS.map((name, i) => (
          <div key={name}>
            <Select label={name} value={picked[i]} onChange={(v) => setPicked((p) => p.map((x, j) => (j === i ? v : x)))} options={i === 2 ? [{ value: NONE, label: "None" }, ...options] : options} />
            {picked[i] === PASTE && <TextArea value={pasted[i]} onChange={(v) => setPasted((p) => p.map((x, j) => (j === i ? v : x)))} rows={4} placeholder="Paste the reply" className="mt-2" />}
          </div>
        ))}
      </div>
      <div data-testid="review-results">
        {!result && <p className="mt-5 text-[13.5px] text-ink3">Pick or paste two quotes to compare them.</p>}
        {result && "problem" in result && <p className="mt-5 text-[13.5px] text-warn">{result.problem}</p>}
        {result && "delta" in result && (
          <>
            <h3 className={h}>Dollar figures</h3>
            {!result.was.length || !result.is.length ? (
              <p className="text-[13.5px] text-ink2">No comparable dollar figures in one or both replies.</p>
            ) : JSON.stringify(result.was) === JSON.stringify(result.is) ? (
              <p className="text-[13.5px] text-ok">Same figures in the same order: {result.was.join("  /  ")}</p>
            ) : (
              <p className="whitespace-pre-line text-[13.5px] text-warn">{`Original  ${result.was.join("  /  ")}\nRevised  ${result.is.join("  /  ")}`}</p>
            )}
            <h3 className={h}>Changed lines</h3>
            {!result.delta.length && <p className="text-[13.5px] text-ink2">No line differences found.</p>}
            <ul className="space-y-1">
              {result.delta.map((d, i) => (
                <li key={i} className={clsx("flex gap-2.5 rounded-lg px-2.5 py-1.5 text-[13.5px] leading-snug", d.mode === "added" ? "bg-ok/10" : "bg-red/10")} data-mode={d.mode}>
                  <span className={clsx("hud-mono shrink-0", d.mode === "added" ? "text-ok" : "text-red")}>{d.mode === "added" ? "+" : "−"}</span>
                  <span className={d.mode === "added" ? "" : "text-ink2"}>{d.text || "[blank line]"}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <h3 className={h}>Find wording</h3>
        <TextField label="Look for a phrase in all three" value={term} onChange={setTerm} placeholder="access door" />
        {term.trim() &&
          texts.map((t, i) => {
            if (!t.trim()) return null;
            const found = termLines(t, term);
            return (
              <p key={i} className="mt-2 whitespace-pre-line text-[13.5px] leading-snug">
                <span className="text-ink3">{PARTS[i]}: </span>
                {found.length ? found.join("\n") : <span className="text-warn">not found</span>}
              </p>
            );
          })}
        {texts.some((t) => t.trim()) && (
          <>
            <h3 className={h}>Format</h3>
            {texts.map((t, i) => t.trim() && (
              <p key={i} className="text-[13.5px] leading-snug text-ink2">
                <span className="text-ink3">{PARTS[i]}: </span>
                {singleBlock(t) ? "one complete fenced block" : "not one complete fenced block. The fence lines may be missing in pasted text."}
              </p>
            ))}
          </>
        )}
        <p className="mt-5 text-[12.5px] leading-snug text-ink3">This compares text. Review the full findings, scope, exclusions, prices and crew tasks before use.</p>
      </div>
    </Sheet>
  );
}
