"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { ArrowUp, FileText, Mic, Paperclip, Square, X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { getRecognition, type Rec } from "@/components/VoiceInput";
import { prepareAttachment, type PreparedAttachment } from "@/lib/composer/run";

const ANY_FILE = "image/*,application/pdf,.pdf,.docx,.txt,.md,.csv";

/** Where a message is typed, dictated and given files. The same one in every conversation. */
export function MessageBox({ inputRef, fileRef: given, label, placeholder, draft, setDraft, files, setFiles, busy, onSend, onStop, onFile, onListening, most = 12, accept = ANY_FILE }: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Lets a button elsewhere open the photo picker. */
  fileRef?: React.RefObject<HTMLInputElement | null>;
  label: string;
  placeholder: string;
  draft: string;
  setDraft: (v: string | ((s: string) => string)) => void;
  files: PreparedAttachment[];
  setFiles: (f: PreparedAttachment[] | ((f: PreparedAttachment[]) => PreparedAttachment[])) => void;
  busy: boolean;
  onSend: () => void;
  onStop: () => void;
  /** Something to tell the rep about a file that was just added. */
  onFile?: (a: PreparedAttachment) => string | null;
  onListening?: (on: boolean) => void;
  most?: number;
  accept?: string;
}) {
  const toast = useToast();
  const own = useRef<HTMLInputElement>(null);
  const fileRef = given ?? own;
  const [attaching, setAttaching] = useState(false);
  const [listening, setListening] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const rec = useRef<Rec | null>(null);
  useEffect(() => setMicOk(!!getRecognition()), []);
  // Nobody is listened to after the box is gone.
  useEffect(() => () => rec.current?.stop(), []);

  // The box grows with the text, up to about a third of the screen.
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

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setAttaching(true);
    for (const f of Array.from(list).slice(0, Math.max(0, most - files.length))) {
      try {
        const a = await prepareAttachment(f);
        setFiles((x) => [...x, a]);
        const note = onFile?.(a);
        if (note) toast(note, "info");
      } catch (e) {
        toast(e instanceof Error ? e.message : `Couldn't read ${f.name}`, "error");
      }
    }
    setAttaching(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const toggleMic = () => {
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
      setDraft((base + said).replace(/\s+/g, " "));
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
      toast("Couldn't start dictation.", "error");
    }
  };

  useEffect(() => onListening?.(listening), [listening, onListening]);

  const canSend = !busy && !attaching && (draft.trim().length > 0 || files.length > 0);
  const send = () => {
    if (!canSend) return;
    if (listening) rec.current?.stop();
    onSend();
  };

  return (
    <>
      {(files.length > 0 || attaching) && (
        <div className="mb-2 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {files.map((f, i) => (
            <span key={f.name + i} className="msg-in relative flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-surface2 py-1 pl-1 pr-7 text-[12px] text-ink2">
              {f.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.preview} alt="" className="h-8 w-8 rounded-lg object-cover" />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface3 text-ink3">
                  <FileText size={15} />
                </span>
              )}
              <span className="max-w-[130px] truncate">{f.name}</span>
              <button className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-ink3 hover:text-ink" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>
                <X size={14} />
              </button>
            </span>
          ))}
          {attaching && (
            <span className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 px-3 text-[12px] text-ink3">
              <Spinner size={12} /> Reading
            </span>
          )}
        </div>
      )}
      <div className={clsx("dock-panel flex items-end gap-1 rounded-[24px] border border-white/10 bg-surface/95 p-1.5 backdrop-blur-xl", busy && "dock-busy")}>
        <input ref={fileRef} type="file" multiple hidden accept={accept} onChange={(e) => void addFiles(e.target.files)} />
        <button className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink2 transition hover:bg-surface2 hover:text-ink" onClick={() => fileRef.current?.click()} aria-label="Attach photos or files" disabled={busy}>
          <Paperclip size={19} />
        </button>
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={busy ? "Working…" : placeholder}
          className="max-h-[34vh] min-h-[40px] flex-1 resize-none bg-transparent px-1.5 py-2.5 text-[16px] leading-[1.35] text-ink outline-none placeholder:text-ink3"
          aria-label={label}
        />
        {micOk && (
          <button className={clsx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition", listening ? "mic-live bg-red/15 text-red" : "text-ink2 hover:bg-surface2 hover:text-ink")} onClick={toggleMic} aria-label={listening ? "Stop dictation" : "Dictate"} disabled={busy}>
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
