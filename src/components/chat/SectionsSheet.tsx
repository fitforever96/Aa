"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { ChevronDown, Lock, LockOpen, Sparkles } from "lucide-react";
import { Callout, Sheet, Spinner } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { useToast } from "@/components/shell/Toast";
import { blockFields, blockKind, blockTitle, editableStory, isLeftOut, lockBlock, withField, writeBlock } from "@/lib/composer/edit";
import { rewriteBlock, TurnError } from "@/lib/composer/run";
import { isAppBlock } from "@/lib/story/blocks";
import type { EngineState } from "@/lib/client";
import type { Proposal, StoryBlock } from "@/lib/types";
import { useAI } from "@/lib/client";

const APP: Record<string, string> = { options: "Optional service", schedules: "Site schedule", guarantee: "Guarantee wording", terms: "Responsibilities and exclusions", prices: "Price summary", next: "Next step", sources: "Sources" };

type Commit = (run: () => Promise<Proposal>) => Promise<Proposal>;
const alone: Commit = (run) => run();

/** Every section of the document: rewrite one with Claude, edit it by hand, or lock it so nothing touches it. */
export function SectionsSheet({ proposal, open, onClose, engine, commit = alone }: { proposal: Proposal; open: boolean; onClose: () => void; engine: EngineState; /** Saves what is on screen first. The step screens keep a working copy. */ commit?: Commit }) {
  const story = useMemo(() => (open ? editableStory(proposal) : null), [proposal, open]);
  const [at, setAt] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Sections" side tall>
      <p className="mb-3 text-[13px] leading-snug text-ink2">Rewrite one section, change it by hand, or lock it. The other sections, prices and terms stay as they are.</p>
      <ul className="space-y-2">
        {story?.blocks.map((b, i) => {
          const app = isAppBlock(b) && b.kind !== "scope";
          const id = b.id ?? `${b.kind}:${i}`;
          return app ? (
            <li key={id} className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-white/10 px-4 py-2.5">
              <span className="text-[13.5px] text-ink2">{APP[b.role ?? ""] ?? blockTitle(b)}</span>
              <span className="hud-mono shrink-0 text-[10px] uppercase text-ink3">From your quote</span>
            </li>
          ) : (
            <Section key={id} block={b} proposal={proposal} open={at === id} onToggle={() => setAt(at === id ? null : id)} engine={engine} commit={commit} />
          );
        })}
      </ul>
    </Sheet>
  );
}

function Section({ block, proposal, open, onToggle, engine, commit }: { block: StoryBlock; proposal: Proposal; open: boolean; onToggle: () => void; engine: EngineState; commit: Commit }) {
  const AI = useAI().name;
  const toast = useToast();
  const [ask, setAsk] = useState("");
  const [draft, setDraft] = useState<StoryBlock | null>(null);
  const [busy, setBusy] = useState<"rewrite" | "save" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const title = blockTitle(block);
  const shown = draft ?? block;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(block);
  const text = blockFields(block)
    .map((f) => f.value)
    .filter((v) => v && v !== title)
    .join(" ");

  const lock = async () => {
    try {
      await commit(() => lockBlock(proposal.id, block.id!, !block.locked));
      toast(block.locked ? "Unlocked." : `Locked. ${AI} won’t change this section.`, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't change the lock.", "error");
    }
  };
  const rewrite = async () => {
    setBusy("rewrite");
    setProblem(null);
    try {
      let said = "";
      await commit(async () => {
        const r = await rewriteBlock({ proposalId: proposal.id, blockId: block.id!, title, instruction: ask.trim() });
        said = r.turn.text;
        return r.proposal;
      });
      setAsk("");
      setDraft(null);
      toast(said, "ok");
    } catch (e) {
      setProblem(e instanceof TurnError ? `${e.fault.message} ${e.fault.action}` : e instanceof Error ? e.message : "The section was left as it was.");
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    if (!draft) return;
    setBusy("save");
    try {
      let conflicts: string[] = [];
      await commit(async () => {
        const r = await writeBlock(proposal.id, draft, title);
        conflicts = r.conflicts;
        return r.proposal;
      });
      setDraft(null);
      setProblem(conflicts.length ? `Saved, but check this against the quote: ${conflicts.join(" ")}` : null);
      if (!conflicts.length) toast("Saved.", "ok");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className={clsx("card overflow-hidden", block.locked && "border-info/30")}>
      <div className="flex items-stretch">
        <button className="min-w-0 flex-1 px-4 py-3 text-left" aria-expanded={open} onClick={onToggle}>
          <span className="hud-mono block text-[10px] uppercase text-ink3">
            {blockKind(block)}
            {isLeftOut(proposal, block.id) && " · Not on the pages"}
          </span>
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold">{title}</span>
            <ChevronDown size={15} className={clsx("shrink-0 text-ink3 transition-transform duration-300", open && "rotate-180")} />
          </span>
          {!open && text && <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug text-ink3">{text}</span>}
        </button>
        <button className={clsx("flex w-12 shrink-0 items-center justify-center border-l hairline", block.locked ? "text-info" : "text-ink3 hover:text-ink")} aria-pressed={!!block.locked} aria-label={`${block.locked ? "Unlock" : "Lock"} section: ${title}`} onClick={() => void lock()}>
          {block.locked ? <Lock size={16} /> : <LockOpen size={16} />}
        </button>
      </div>
      <Collapse open={open}>
        <div className="space-y-3 border-t hairline p-4">
          {block.locked ? (
            <p className="text-[13px] text-ink2">This section is locked. Unlock it to change the wording.</p>
          ) : (
            <>
              <div>
                <label className="field-label" htmlFor={`ask-${block.id}`}>
                  Rewrite this section
                </label>
                <textarea id={`ask-${block.id}`} className="input resize-y leading-relaxed" rows={2} value={ask} placeholder="What should be different? For example: shorter, and lead with the loading docks." onChange={(e) => setAsk(e.target.value)} />
                <button className="btn-primary mt-2 !py-2.5 text-[13.5px]" disabled={!!busy || !engine.ready} onClick={() => void rewrite()}>
                  {busy === "rewrite" ? <Spinner size={14} /> : <Sparkles size={15} />} {busy === "rewrite" ? `${AI} is writing` : `Rewrite with ${AI}`}
                </button>
                {!engine.ready && <p className="mt-1.5 text-[12px] text-ink3">{AI} isn’t connected. You can still edit the words below.</p>}
              </div>
              <div className="space-y-2.5 border-t hairline pt-3">
                {blockFields(shown).map((f) => (
                  <label key={f.key} className="block">
                    <span className="field-label">{f.label}</span>
                    {f.long ? <textarea className="input resize-y leading-relaxed" rows={Math.min(8, Math.max(2, Math.ceil(f.value.length / 60)))} value={f.value} onChange={(e) => setDraft(withField(shown, f.key, e.target.value))} /> : <input className="input" value={f.value} onChange={(e) => setDraft(withField(shown, f.key, e.target.value))} />}
                  </label>
                ))}
                {dirty && (
                  <div className="flex gap-2">
                    <button className="btn-secondary !py-2.5 text-[13.5px]" disabled={!!busy} onClick={() => void save()}>
                      {busy === "save" && <Spinner size={14} />} Save wording
                    </button>
                    <button className="btn-ghost !py-2.5 text-[13.5px]" onClick={() => setDraft(null)}>
                      Discard
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
          {problem && (
            <div role="alert">
              <Callout tone="warn">{problem}</Callout>
            </div>
          )}
        </div>
      </Collapse>
    </li>
  );
}
