"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { PencilLine, Plus, TextSelect } from "lucide-react";
import { Sheet } from "@/components/ui";
import { db } from "@/lib/db";
import { asSuggestion } from "@/lib/quote/research";
import type { Proposal } from "@/lib/types";
import { nameOf } from "./Frame";
import { ProposalLine, ProposalPicker } from "./Proposals";

/** The words the rep has marked inside an answer. A click on a button clears the marking a moment later, so they are kept that long. */
function useMarked(): string {
  const [words, setWords] = useState("");
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = () => {
      const s = document.getSelection();
      const inside = (n: Node | null | undefined) => (n instanceof Element ? n : n?.parentElement)?.closest("[data-answer]");
      const said = s && !s.isCollapsed && inside(s.anchorNode) && inside(s.anchorNode) === inside(s.focusNode) ? s.toString().replace(/\s+/g, " ").trim() : "";
      clearTimeout(t);
      if (said) setWords(said);
      else t = setTimeout(() => setWords(""), 400);
    };
    document.addEventListener("selectionchange", on);
    return () => {
      clearTimeout(t);
      document.removeEventListener("selectionchange", on);
    };
  }, []);
  return words;
}

/**
 * Words from research that belong in a proposal. The rep picks and changes them here, sees where they go
 * and how they are marked, and confirms. Until the message is sent there, no proposal changes.
 */
export function UseInProposal({ text, site }: { text: string; site: Proposal | null }) {
  const router = useRouter();
  const [words, setWords] = useState(text);
  const [to, setTo] = useState<string | "new" | null>(null);
  const [picking, setPicking] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const marked = useMarked();
  // The place it goes to is read again, so a proposal deleted in the meantime is never written to.
  const place = useLiveQuery(async () => (to && to !== "new" ? ((await db().proposals.get(to)) ?? null) : undefined), [to]);
  const say = words.trim();
  const message = to ? asSuggestion(say, to === "new" ? "new" : "proposal") : "";
  const go = () => router.push(to === "new" ? `/compose?q=${encodeURIComponent(message)}` : `/compose?id=${encodeURIComponent(to!)}&q=${encodeURIComponent(message)}`);
  return (
    <section className="psx-box psx-pad" aria-label="Proposal wording">
      <div className="psx-spread">
        <h2 className="psx-title">Proposal wording</h2>
        <span className="psx-tag">Research suggestion</span>
      </div>
      <textarea ref={box} className="psx-say mt-5 [field-sizing:content]" aria-label="Proposal wording" placeholder="Mark the words you want in the answer above, or type them here." rows={Math.max(2, Math.ceil(words.length / 74))} value={words} onChange={(e) => setWords(e.target.value)} />
      <div className="psx-row psx-wrap mt-5 !gap-4">
        <button type="button" className="btn-primary" disabled={!say} onClick={() => (site ? setTo(site.id) : setPicking(true))}>
          <Plus size={16} aria-hidden /> Use in proposal
        </button>
        <button type="button" className="btn-secondary" disabled={!say} onClick={() => setTo("new")}>
          Start a proposal with this
        </button>
        {marked && marked !== say && (
          <button type="button" className="psx-link" onMouseDown={(e) => e.preventDefault()} onClick={() => setWords(marked)}>
            <TextSelect strokeWidth={1.8} aria-hidden /> Use the marked words
          </button>
        )}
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
      <p className="psx-dim mt-4 text-[12.5px]">You see the words and where they go before anything happens. In the proposal they stay a suggestion, not something seen on site.</p>
      <ProposalPicker open={picking} title="Use in which proposal?" note="Choose where these words go. You see them once more before you confirm." onPick={(p) => setTo(p.id)} onClose={() => setPicking(false)} />
      <Sheet
        open={!!to}
        onClose={() => setTo(null)}
        title={to === "new" ? "Start a proposal with this" : "Use in proposal"}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setTo(null)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled={to !== "new" && !place} onClick={go}>
              {to === "new" ? "Put it in a new proposal" : "Put it in the message box"}
            </button>
          </div>
        }
      >
        <dl className="grid gap-4 text-[14px]">
          <div>
            <dt className="mb-1.5 flex items-center justify-between text-[12.5px] text-ink3">
              Goes to
              <button
                type="button"
                className="font-medium text-red"
                onClick={() => {
                  setTo(null);
                  setPicking(true);
                }}
              >
                Choose another
              </button>
            </dt>
            <dd className="card px-4 py-3">{to === "new" ? <b>A new proposal</b> : place ? <ProposalLine p={place} twin /> : place === null ? "This proposal is no longer on this device. Choose another." : "…"}</dd>
          </div>
          <div>
            <dt className="mb-1.5 text-[12.5px] text-ink3">The message, word for word</dt>
            <dd className="card max-h-[38vh] overflow-y-auto whitespace-pre-wrap px-4 py-3 leading-relaxed">{message}</dd>
          </div>
        </dl>
        <p className="mb-1 mt-4 text-[13px] leading-snug text-ink2">{to === "new" ? "It goes into the message box of a new proposal. You can change it there, and nothing is made until you send it." : place ? `It goes into the message box of ${nameOf(place)}. You can change it there, and the proposal stays as it is until you send it.` : ""}</p>
      </Sheet>
    </section>
  );
}
