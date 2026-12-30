"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MessagesSquare, Sparkles } from "lucide-react";
import { Badge, Callout, Card, SectionTitle, Spinner } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { fault } from "@/lib/ai/meta";
import { PATH_TITLE } from "@/lib/negotiation/options";
import { ClaudeProblem } from "./RequestForm";
import type { Negotiation } from "./useNegotiation";
import { useAI } from "@/lib/client";

/** The words for the customer, and only those. Figures, targets and reasons stay out of this panel. */
export function ReplyPanel({ n, desk }: { n: Negotiation; /** The desktop look, with the buttons that go under the words. */ desk?: ReactNode }) {
  const AI = useAI().name;
  const [asking, setAsking] = useState(false);
  const [wish, setWish] = useState("");
  const r = n.reply;
  // The box is as tall as the reply, so nothing in it is hidden.
  const box = useRef<HTMLTextAreaElement>(null);
  const inPage = !!desk;
  useLayoutEffect(() => {
    if (!box.current) return;
    box.current.style.height = "";
    // The browser fits it by itself where it can, also when the window changes.
    if (inPage && CSS.supports("field-sizing", "content")) return;
    box.current.style.height = "auto";
    box.current.style.height = `${box.current.scrollHeight + 2}px`;
  }, [r?.text, n.chosen, n.writing, inPage]);
  const f = n.replyFault ?? (n.engine.known && n.engine.blocked ? fault(n.engine.blocked, "", null, n.engine.ai.id) : null);
  const rewrite = (w: string) => {
    setAsking(false);
    setWish("");
    void n.write(w);
  };
  return (
    <Card>
      {desk ? (
        <div className="mb-5 flex items-center gap-2.5">
          <span className="psx-square psx-hot" aria-hidden>
            <MessagesSquare size={18} strokeWidth={1.8} />
          </span>
          <h2 className="psx-title flex-1">What to say</h2>
          <Badge>{PATH_TITLE[n.chosen]}</Badge>
        </div>
      ) : (
        <SectionTitle action={<Badge>{PATH_TITLE[n.chosen]}</Badge>}>Reply to the customer</SectionTitle>
      )}
      {n.writing ? (
        <div role="status" className="space-y-2.5 py-1">
          <p className="flex items-center gap-2.5 text-[14px]">
            <Spinner size={15} /> {AI} is writing this reply
          </p>
          {[96, 88, 60].map((w) => (
            <div key={w} className="doc-skeleton relative h-3 overflow-hidden rounded bg-surface2" style={{ width: `${w}%` }} />
          ))}
        </div>
      ) : r?.text ? (
        <>
          <textarea ref={box} key={n.chosen} aria-label="Reply to the customer" className={desk ? "psx-say" : "input resize-none leading-relaxed"} rows={3} value={r.text} onChange={(e) => n.edit(e.target.value)} />
          {r.outdated && <p className="mt-2 text-[13px] leading-snug text-warn">The option changed after you edited this. Check the wording, or have {AI} write it again.</p>}
          {r.problems.length > 0 && (
            <ul role="status" className="mt-2 space-y-1 text-[13px] leading-snug text-warn">
              {r.problems.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[12px] leading-snug text-ink3">{r.by === "claude" ? `Written by ${r.model ?? AI}. The app put in the prices and checked it against this option.` : r.by === "app" ? `Standard wording made from the quote, without ${AI}.` : "Edited by you. The app still checks it against this option."}</p>
          {!n.engine.blocked && (
            <div className="mt-1.5">
              <button className="flex min-h-[40px] items-center gap-1.5 text-[13px] font-medium text-red" aria-expanded={asking} onClick={() => setAsking(!asking)}>
                <Sparkles size={14} /> Have {AI} rewrite it
              </button>
              <Collapse open={asking}>
                <div className="flex flex-col gap-2 pb-1 pt-1 sm:flex-row">
                  <input className="input flex-1" aria-label="What should be different?" placeholder="What should be different? Optional" value={wish} onChange={(e) => setWish(e.target.value)} onKeyDown={(e) => e.key === "Enter" && rewrite(wish)} />
                  <button className="btn-secondary" onClick={() => rewrite(wish)}>
                    Rewrite
                  </button>
                </div>
              </Collapse>
            </div>
          )}
        </>
      ) : f ? (
        <ClaudeProblem f={f} onRetry={() => void n.write()} instead="Use the standard reply" onInstead={n.standard} note={`Plain wording the app makes from the quote, not written by ${AI}.`} />
      ) : (
        <Callout tone="warn" title={`${AI}’s wording wasn’t used`}>
          <p>{r?.why ?? "It didn’t fit this option."}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={() => void n.write()}>
              Ask {AI} again
            </button>
            <button className="btn-ghost !py-2.5 text-[13.5px]" onClick={n.standard}>
              Use the standard reply
            </button>
          </div>
        </Callout>
      )}
      {desk}
    </Card>
  );
}
