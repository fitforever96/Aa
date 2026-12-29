"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { CheckCircle2, ExternalLink, KeyRound, TriangleAlert } from "lucide-react";
import { Spinner } from "@/components/ui";
import { rememberAI, useEngine } from "@/lib/client";
import { db } from "@/lib/db";
import type { Fault } from "@/lib/ai/meta";
import type { Settings } from "@/lib/types";

const KEYS_PAGE = "https://platform.claude.com/settings/keys";

/** Where a key is made. */
export const KeysLink = ({ className = "font-medium text-red" }: { className?: string }) => (
  <a className={clsx("inline-flex items-center gap-1", className)} href={KEYS_PAGE} target="_blank" rel="noopener noreferrer">
    platform.claude.com <ExternalLink size={12} />
  </a>
);

/**
 * Paste-once Claude API key for on-device AI. The key stays in this device's local database only.
 * A saved key that Claude refuses is replaced right here: the new one is tried first, and only kept when it works.
 */
export function ClaudeKeySetup({ settings, short, onConnected }: { settings: Settings; /** Only the box: the steps are explained around it. */ short?: boolean; /** What was waiting for the connection can go on. */ onConnected?: () => void }) {
  const engine = useEngine();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"new" | "saved" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = !!settings.ai.apiKey;
  const refused = saved && engine.problem?.kind === "auth";
  // Whatever waited for the key goes on once every part of the screen knows about the new one.
  const [go, setGo] = useState(false);
  const next = useRef(onConnected);
  next.current = onConnected;
  const up = go && engine.ready && engine.link === "up";
  useEffect(() => {
    if (!up) return;
    const t = setTimeout(() => {
      setGo(false);
      next.current?.();
    }, 200);
    return () => clearTimeout(t);
  }, [up]);

  const connect = async (which: "new" | "saved") => {
    if (busy) return;
    const k = ((which === "saved" ? settings.ai.apiKey : key) ?? "").replace(/\s+/g, "");
    if (!/^sk-ant-/.test(k)) return setMsg({ ok: false, text: "That doesn’t look like a Claude API key. It starts with “sk-ant-”." });
    setBusy(which);
    setMsg(null);
    try {
      const { testKey } = await import("@/lib/ai/direct");
      const { text, meta } = await testKey(k);
      if (which === "new") await db().settings.update("settings", { "ai.apiKey": k, "ai.consent": true, updatedAt: new Date().toISOString() });
      await rememberAI({ ok: meta });
      setKey("");
      setMsg({ ok: true, text });
      setGo(true);
    } catch (e) {
      const f = (e as { fault?: Fault }).fault;
      if (f) await rememberAI({ failed: { at: new Date().toISOString(), kind: f.kind, message: f.message, requestId: f.requestId } });
      setMsg({ ok: false, text: which === "new" && f?.kind === "auth" ? "Claude doesn’t accept this key either. Copy the whole key again, or create a new one." : e instanceof Error ? e.message : "Couldn’t connect." });
    } finally {
      setBusy(null);
    }
  };
  const remove = () => {
    if (!confirm("Remove the Claude API key from this device? Claude can’t write until you add one again.")) return;
    setMsg(null);
    void db().settings.update("settings", { "ai.apiKey": "", "ai.consent": false });
  };

  return (
    <div className="space-y-2.5">
      {saved && !refused && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ok/10 px-3.5 py-3">
          <span className="flex items-center gap-2 text-[14px] font-medium text-ok">
            <CheckCircle2 size={17} /> {settings.ai.consent ? "Claude key saved on this device" : "Key saved · AI paused"}
          </span>
          <button className="btn-secondary btn-sm" disabled={!!busy} onClick={() => void connect("saved")}>{busy ? "Testing…" : "Test connection"}</button>
          <button className="btn-ghost btn-sm" disabled={!!busy} onClick={remove}>
            Remove
          </button>
        </div>
      )}
      {refused && !short && (
        <div className="rounded-xl bg-warn/10 px-3.5 py-3">
          <p className="flex items-center gap-2 text-[14px] font-medium text-warn">
            <TriangleAlert size={17} className="shrink-0" /> Claude doesn’t accept the saved key any more
          </p>
          <p className="mt-1 text-[13px] leading-snug text-ink2">It was probably deleted, turned off or replaced. Create a new key at <KeysLink className="text-info" /> and paste it below. Your proposals stay as they are.</p>
        </div>
      )}
      {!saved && !short && (
        <div className="text-[13.5px] leading-relaxed text-ink2">
          Paste your Claude key once. Claude then writes your proposals, reads your photos and files, and looks things up. Get the key at <KeysLink className="text-info" /> › API Keys › Create Key.
        </div>
      )}
      {(!saved || refused) && (
        <>
          <div className="flex gap-2">
            <input
              className="input font-mono"
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={refused ? "New key, sk-ant-…" : "sk-ant-…"}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Claude API key"
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                void connect("new");
              }}
            />
            <button className="btn-primary shrink-0" disabled={!!busy || !key.trim()} onClick={() => void connect("new")}>
              {busy === "new" ? <Spinner /> : <KeyRound size={16} />} Connect
            </button>
          </div>
          {refused && !short && (
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => void connect("saved")}>
                {busy === "saved" ? "Testing…" : "Try the saved key again"}
              </button>
              <button className="btn-ghost btn-sm" disabled={!!busy} onClick={remove}>
                Remove
              </button>
            </div>
          )}
        </>
      )}
      {msg && (
        <div role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-[13px] text-ok" : "text-[13px] text-red"}>
          {msg.text}
        </div>
      )}
    </div>
  );
}
