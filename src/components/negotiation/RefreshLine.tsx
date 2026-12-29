"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { Spinner } from "@/components/ui";
import type { EngineState } from "@/lib/client";
import type { Refresh } from "@/lib/composer/refresh";
import { useAI } from "@/lib/client";

/** What Claude is doing with the wording after the deal changed, and the way to try again. */
export function RefreshLine({ r, engine, onRun }: { r: Refresh | null; engine: EngineState; onRun: () => void }) {
  const AI = useAI().name;
  // A dropped connection is tried again by itself, once, when Claude is back.
  const resent = useRef(false);
  const dropped = r?.state === "failed" && ["network", "offline"].includes(r.fault?.kind ?? "");
  useEffect(() => {
    if (!dropped || engine.link !== "up" || resent.current) return;
    resent.current = true;
    const t = setTimeout(onRun, 1200);
    return () => clearTimeout(t);
  }, [dropped, engine.link, onRun]);

  if (r?.state === "running" || r?.state === "done")
    return (
      <p className="flex items-center gap-2 text-[13.5px] leading-snug text-ink2" role="status" data-testid="refresh-state">
        {r.state === "running" ? <Spinner size={14} /> : <Check size={16} className="shrink-0 text-ok" />}
        {r.state === "running" ? `${AI} is updating the wording to match. You can close this and keep going.` : `${AI} updated the wording to match.`}
      </p>
    );
  return (
    <div role={r?.fault ? "alert" : undefined} data-testid="refresh-state">
      {r?.fault && (
        <p className="mb-2.5 text-[13.5px] leading-snug text-warn">
          The deal is saved, but {AI} couldn’t update the wording. {r.fault.message} {r.fault.action}
        </p>
      )}
      {engine.blocked ? (
        <p className="text-[13.5px] leading-snug text-ink2">
          The wording is plain for now. <Link href="/settings" className="font-semibold text-red">Connect {AI}</Link> to have it updated.
        </p>
      ) : (
        <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={onRun}>
          <Sparkles size={15} /> {r?.fault ? "Try again" : `Have ${AI} refresh the wording`}
        </button>
      )}
    </div>
  );
}
