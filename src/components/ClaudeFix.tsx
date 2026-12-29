"use client";

import Link from "next/link";
import { ClaudeKeySetup, KeysLink } from "@/components/ClaudeKeySetup";
import type { FaultKind } from "@/lib/ai/meta";
import { NEEDS_SETUP, useAI, useAIStatus, useSettings } from "@/lib/client";

/** The key lives on this device, so a new one can be pasted wherever its absence shows. */
export const useKeyHere = (kind: FaultKind | undefined) => {
  const ai = useAIStatus();
  return (kind === "auth" || kind === "key") && ai?.mode !== "server";
};

/**
 * What only the rep can put right about the connection, at the place where it got in the way:
 * a key is pasted here, everything else opens Settings.
 */
export function ClaudeFix({ kind, onConnected }: { kind: FaultKind; /** Goes on with what was waiting. */ onConnected?: () => void }) {
  const settings = useSettings();
  const here = useKeyHere(kind);
  const ai = useAI();
  if (!NEEDS_SETUP.has(kind)) return null;
  if (here && settings)
    return (
      <div className="w-full space-y-2.5">
        <p className="text-[13px] leading-snug text-ink2">
          Open <KeysLink />, tap {ai.keysButton}, copy the key and paste it here.
        </p>
        <ClaudeKeySetup settings={settings} short onConnected={onConnected} />
      </div>
    );
  return (
    <Link href="/settings#ai" className="btn-primary !py-2.5 text-[13.5px]">
      Open {ai.name} settings
    </Link>
  );
}
