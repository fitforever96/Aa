"use client";

import Link from "next/link";
import clsx from "clsx";
import { useMasterMemory } from "@/lib/memory";

/** Two words next to Claude's own status: does it have the rep's master memory? */
export function MemoryStatus({ className }: { className?: string }) {
  const { state } = useMasterMemory();
  if (state === "loaded")
    return (
      <span className={clsx("whitespace-nowrap", className)} data-testid="memory-status">
        Memory loaded
      </span>
    );
  if (state !== "locked") return null;
  return (
    <Link href="/settings#private" className={clsx("whitespace-nowrap text-warn underline decoration-warn/40 underline-offset-4", className)} data-testid="memory-status">
      No memory
    </Link>
  );
}
