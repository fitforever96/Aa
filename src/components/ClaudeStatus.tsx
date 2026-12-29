"use client";

import Link from "next/link";
import clsx from "clsx";
import { NEEDS_SETUP, type EngineState } from "@/lib/client";
import type { FaultKind } from "@/lib/ai/meta";

const down = (ai: string): Partial<Record<FaultKind, string>> => ({ key: `Connect ${ai}`, consent: `${ai} is paused`, offline: "No internet", auth: `${ai} key not accepted`, billing: `${ai} is out of credit`, model: `${ai} model not allowed`, rate: `${ai} is busy`, overloaded: `${ai} is busy` });

/** The connection in two or three words. Everything in this file is about the AI the rep picked. */
export function claudeWord(e: EngineState): string {
  const ai = e.ai.name;
  if (e.blocked) return down(ai)[e.blocked]!;
  if (e.link === "up") return `${ai} connected`;
  return e.problem ? (down(ai)[e.problem.kind] ?? `Reconnecting to ${ai}`) : `Connecting to ${ai}`;
}

export const claudeUp = (e: EngineState) => e.ready && e.link === "up";
/** Nothing is wrong, the first check just isn't back yet. */
const settling = (e: EngineState) => e.ready && e.link !== "up" && !e.problem;
/** Does the rep have to do something in Settings? */
export const claudeNeedsSetup = (e: EngineState) => NEEDS_SETUP.has(e.blocked && e.blocked !== "offline" ? e.blocked : (e.problem?.kind ?? "network"));

export function ClaudeDot({ engine }: { engine: EngineState }) {
  const up = claudeUp(engine);
  return (
    <span className={clsx("relative inline-flex h-1.5 w-1.5 shrink-0", up ? "text-ok" : settling(engine) ? "text-ink3" : "text-warn")}>
      {up && <span className="build-ping absolute inset-0 rounded-full bg-current" />}
      <span className="relative h-1.5 w-1.5 rounded-full bg-current" />
    </span>
  );
}

/** Dot and words; leads to Settings when something has to be fixed there. */
export function ClaudeStatus({ engine, className }: { engine: EngineState; className?: string }) {
  const words = (
    <>
      <ClaudeDot engine={engine} /> <span className={claudeUp(engine) || settling(engine) ? "" : "text-warn"}>{claudeWord(engine)}</span>
    </>
  );
  const cls = clsx("inline-flex items-center gap-2", className);
  if (!engine.known) return <span className={cls}>&nbsp;</span>;
  return claudeUp(engine) || settling(engine) || !claudeNeedsSetup(engine) ? (
    <span className={cls} data-testid="claude-status">
      {words}
    </span>
  ) : (
    <Link href="/settings#ai" className={clsx(cls, "underline decoration-warn/40 underline-offset-4")} data-testid="claude-status">
      {words}
    </Link>
  );
}
