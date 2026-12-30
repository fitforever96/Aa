"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { ArrowUp, ChevronDown, Mic, Square } from "lucide-react";
import { useToast } from "@/components/shell/Toast";
import { getRecognition, type Rec } from "@/components/VoiceInput";
import type { Kind } from "@/lib/residential/engine";

export type Target = Kind | "auto";
/** What a request asks for. "Auto" reads it from the words, as the two documents describe it. */
export const TARGETS: { value: Target; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "proposal", label: "Proposal" },
  { value: "bms", label: "BMS" },
  { value: "workOrder", label: "Work order" },
  { value: "forms", label: "Forms" },
  { value: "general", label: "Question" },
];

/** Where a Residential message is typed or dictated, with the kind of output next to it. */
export function Dock({ inputRef, draft, setDraft, target, setTarget, choosing, setChoosing, busy, off, placeholder, onSend, onStop }: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  draft: string;
  setDraft: (v: string) => void;
  target: Target;
  setTarget: (t: Target) => void;
  /** The kinds of output are shown above the box. */
  choosing: boolean;
  setChoosing: (on: boolean) => void;
  busy: boolean;
  /** Nothing can be sent yet. What was typed stays. */
  off: boolean;
  placeholder: string;
  onSend: () => void;
  onStop: () => void;
}) {
  const toast = useToast();
  const [listening, setListening] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const rec = useRef<Rec | null>(null);
  useEffect(() => setMicOk(!!getRecognition()), []);
  useEffect(() => () => rec.current?.stop(), []);
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, Math.round(window.innerHeight * 0.34))}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [draft, placeholder, inputRef]);

  const mic = () => {
    if (listening) return rec.current?.stop();
    const R = getRecognition();
    if (!R) return;
    const r = new R();
    r.continuous = true;
    r.interimResults = true;
    r.lang = "en-US";
    const base = draft ? `${draft.trimEnd()} ` : "";
    r.onresult = (e) => {
      let said = "";
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      setDraft(base + said);
    };
    r.onerror = (e) => {
      setListening(false);
      toast(e.error === "not-allowed" ? "Microphone permission was denied. Use the keyboard dictation key instead." : `Dictation stopped (${e.error}).`, "warn");
    };
    r.onend = () => setListening(false);
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      toast("Couldn’t start dictation.", "error");
    }
  };

  const canSend = !busy && !off && !!draft.trim();
  const send = () => {
    if (!canSend) return;
    if (listening) rec.current?.stop();
    onSend();
  };
  return (
    <>
      {choosing && (
        <div role="radiogroup" aria-label="Requested output" className="msg-in mb-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {TARGETS.map((t) => (
            <button
              key={t.value}
              role="radio"
              aria-checked={target === t.value}
              className={clsx("chip shrink-0 bg-surface/95 !py-2 backdrop-blur-xl", target === t.value && "chip-on")}
              onClick={() => {
                setTarget(t.value);
                setChoosing(false);
                inputRef.current?.focus();
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className={clsx("dock-panel flex items-end gap-1 rounded-[24px] border border-white/10 bg-surface/95 p-1.5 backdrop-blur-xl", busy && "dock-busy")}>
        <button
          className={clsx("flex h-10 shrink-0 items-center gap-1 rounded-full pl-3 pr-2 text-[13px] font-semibold transition hover:bg-surface2", target === "auto" ? "text-ink2" : "bg-red/15 text-ink")}
          onClick={() => setChoosing(!choosing)}
          aria-expanded={choosing}
          aria-label={`Requested output: ${TARGETS.find((t) => t.value === target)!.label}`}
          disabled={busy}
        >
          {TARGETS.find((t) => t.value === target)!.label}
          <ChevronDown size={14} className={clsx("chev text-ink3", choosing && "chev-open")} />
        </button>
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          maxLength={12000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={busy ? "Working…" : placeholder}
          className="max-h-[34vh] min-h-[40px] flex-1 resize-none bg-transparent px-1.5 py-2.5 text-[16px] leading-[1.35] text-ink outline-none placeholder:text-ink3"
          aria-label="Residential message"
        />
        {micOk && (
          <button className={clsx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition", listening ? "mic-live bg-red/15 text-red" : "text-ink2 hover:bg-surface2 hover:text-ink")} onClick={mic} aria-label={listening ? "Stop dictation" : "Dictate"} disabled={busy}>
            {listening ? <Square size={15} fill="currentColor" /> : <Mic size={19} />}
          </button>
        )}
        {busy ? (
          <button className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface3 text-ink transition hover:bg-surface2" onClick={onStop} aria-label="Stop">
            <Square size={13} fill="currentColor" />
          </button>
        ) : (
          <button data-silent className={clsx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition duration-300", canSend ? "send-ready bg-red text-white" : "bg-surface3 text-ink3")} onClick={send} disabled={!canSend} aria-label="Send">
            <ArrowUp size={20} strokeWidth={2.4} />
          </button>
        )}
      </div>
    </>
  );
}
