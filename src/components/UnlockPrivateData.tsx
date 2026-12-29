"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { More, Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { decryptPack, WrongPasscodeError, type EncryptedPack } from "@/lib/privatePack";
import { importBackup } from "@/lib/db";
import { withBase } from "@/lib/base";

/** One-step loader for the encrypted private data pack (historical pricing, precedents, master memory). Folded away unless `compact`: only somebody with a passcode needs it. */
export function UnlockPrivateData({ compact, className }: { compact?: boolean; className?: string }) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(withBase("/private-pack.enc.json"), { cache: "no-store" });
      if (!res.ok) throw new Error("Couldn’t download your encrypted data. Check your connection and try again.");
      const pack = (await res.json()) as EncryptedPack;
      const data = await decryptPack(pack, code);
      const r = await importBackup(data, "merge");
      toast(`Private data loaded: ${r.counts.historical ?? 0} pricing records and your master memory`);
      setCode("");
    } catch (e) {
      setError(e instanceof WrongPasscodeError ? e.message : e instanceof Error ? e.message : "Unlock failed.");
    } finally {
      setBusy(false);
    }
  };

  const form = (
    <>
      <div className="flex gap-2">
        <input
          className="input font-mono uppercase tracking-wider"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label="Private data passcode"
          onKeyDown={(e) => e.key === "Enter" && code.trim() && unlock()}
        />
        <button className="btn-primary shrink-0" disabled={busy || code.replace(/[^a-z0-9]/gi, "").length < 8} onClick={unlock}>
          {busy ? <Spinner /> : <KeyRound size={16} />} Unlock
        </button>
      </div>
      {error && (
        <div role="alert" className="mt-2 text-[12.5px] text-red">
          {error}
        </div>
      )}
    </>
  );
  if (compact) return form;
  return (
    <More label="Have a passcode?" note="Load your past prices and your master memory" className={className}>
      <p className="mb-3 text-[13px] leading-snug text-ink2">Your past prices and your master memory are encrypted. Enter your passcode once on this device to load them.</p>
      {form}
    </More>
  );
}
