"use client";

import Link from "next/link";
import clsx from "clsx";
import { NEEDS_SETUP, type EngineState } from "@/lib/client";
import type { FaultKind } from "@/lib/ai/meta";

const DOWN: Partial<Record<FaultKind, string>> = { key: "Connect Claude", consent: "Claude is paused", offline: "No internet", auth: "Claude key not accepted", billing: "Claude is out of credit", model: "Claude model not allowed", rate: "Claude is busy", overloaded: "Claude is busy" };

/** The connection in two or three words. */
export function claudeWord(e: EngineState): string {
  if (e.blocked) return DOWN[e.blocked]!;
  if (e.link === "up") return "Claude connected";
  return e.problem ? (DOWN[e.problem.kind] ?? "Reconnecting to Claude") : "Connecting to Claude";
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
