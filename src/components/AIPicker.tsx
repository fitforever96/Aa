"use client";

import { Segmented } from "@/components/ui";
import { useAI } from "@/lib/client";
import { updateSettings } from "@/lib/db";
import { AI_LIST, AIS, type AIName } from "@/lib/ai/who";

const use = (ai: AIName) => void updateSettings((s) => void (s.ai.use = ai));

/** Which AI writes. Each keeps its own key, so going back and forth is one tap. */
export function AIPicker({ className }: { className?: string }) {
  return (
    <div role="group" aria-label="Which AI writes" className={className}>
      <Segmented value={useAI().id} onChange={use} options={AI_LIST.map((a) => ({ value: a.id, label: a.name }))} />
    </div>
  );
}

/** The one that isn't in use, for an offer in words. */
export function useOther() {
  const other = AIS[useAI().id === "claude" ? "openai" : "claude"];
  return { name: other.name, use: () => use(other.id) };
}
