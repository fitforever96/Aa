"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCcw, X } from "lucide-react";
import { useDialog } from "@/components/dialog";
import { useWakeLock } from "@/components/chat/keepGoing";
import { Spinner } from "@/components/ui";
import { withBase } from "@/lib/base";
import { useEngine, useSettings } from "@/lib/client";
import { askForMap } from "@/lib/maps/ask";
import { openMapEditor } from "@/lib/maps/host";
import { mapDrafts, saveMap } from "@/lib/maps/store";
import type { ID, Proposal } from "@/lib/types";

/** Longer than that nobody waits in front of a dark page. */
const PATIENCE_MS = 15_000;
const SLOW = "The map editor didn’t open. Check your connection and try again. Your proposal is saved.";

/** The editor keeps an unfinished drawing on this device under this name. Without that copy, opening the map again would cost the drawing. */
function keptHere(proposalId?: ID, mapId?: ID) {
  try {
    return localStorage.getItem(`ops-map-draft:${proposalId || "new"}:${mapId || "new"}`) !== null;
  } catch {
    return false;
  }
}

/** The proposal a map went to, as it is stored now, and which map it is. */
export interface SavedMap {
  proposal: Proposal;
  mapId: ID;
}

/**
 * The map editor over the whole window. It works with what is stored: `before` saves the open proposal
 * first, and every saved map is handed over at once. Opening and closing it writes nothing. An
 * unfinished drawing is kept by the editor itself on this device, so closing, a reload or a lost
 * connection doesn't cost it.
 */
export function MapEditor({ proposalId, mapId, before, onStored, onClose }: { proposalId?: ID; mapId?: ID; before?: () => Promise<unknown>; /** At once, while the editor is still there. */ onStored?: (p: Proposal) => void; /** With null when nothing was saved. */ onClose: (saved: SavedMap | null) => void }) {
  const engine = useEngine();
  const settings = useSettings();
  const panel = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"opening" | "open" | { failed: string }>("opening");
  const [moved, setMoved] = useState<"kept" | "open" | null>(null);
  const [asking, setAsking] = useState(false);
  const [round, setRound] = useState(0);
  const saved = useRef<SavedMap | null>(null);
  const now = useRef({ engine, settings, before, onStored, onClose });
  now.current = { engine, settings, before, onStored, onClose };
  useWakeLock(asking);

  const enter = () => {
    const frame = slot.current?.querySelector("iframe");
    frame?.focus();
    frame?.contentWindow?.focus();
  };
  // Escape belongs to the editor, where it ends a tool or closes a question. Here it only closes a page that never came.
  useDialog(true, () => (state === "open" ? enter() : onClose(saved.current)), panel);

  // The editor is told once which AI answers, so this waits until the app knows it.
  const { known } = engine;
  useEffect(() => {
    if (!known) return;
    let here = true;
    let close = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fail = (why: string) => here && setState({ failed: why });
    setState("opening");
    setMoved(null);
    void (async () => {
      await now.current.before?.();
      if (!here || !slot.current) return;
      const { engine: ai } = now.current;
      const connected = !ai.blocked || ai.blocked === "offline";
      const done = await openMapEditor({
        container: slot.current,
        src: withBase("/map-editor/index.html"),
        proposalId,
        mapId,
        aiName: ai.ai.name,
        listProposals: () => mapDrafts(),
        save: async (x) => {
          const proposal = await saveMap(x);
          saved.current = { proposal, mapId: x.map.id };
          now.current.onStored?.(proposal);
        },
        generate: connected
          ? async (x, signal) => {
              setAsking(true);
              try {
                return await askForMap(x, now.current.settings, signal);
              } finally {
                setAsking(false);
              }
            }
          : undefined,
        ready: () => {
          clearTimeout(timer);
          if (!here) return;
          setState("open");
          enter();
        },
        moved: () => here && setMoved(keptHere(proposalId, mapId) ? "kept" : "open"),
        close: () => here && now.current.onClose(saved.current),
      });
      if (!here) return done();
      close = done;
      timer = setTimeout(() => fail(SLOW), PATIENCE_MS);
    })().catch((e) => fail(e instanceof Error && e.message ? e.message : SLOW));
    return () => {
      here = false;
      clearTimeout(timer);
      close();
    };
  }, [known, proposalId, mapId, round]);

  // Tab leaves the frame at its first and last control. From here it goes straight back in, never to the page behind.
  const guard = <span tabIndex={state === "open" ? 0 : -1} aria-hidden="true" onFocus={enter} />;
  return createPortal(
    <div ref={panel} role="dialog" aria-modal="true" aria-label="Placement map" aria-busy={state === "opening"} tabIndex={-1} className="fixed inset-0 z-[70] flex animate-fade flex-col bg-[#090c11] outline-none">
      {guard}
      {moved && state === "open" && (
        <div role="status" className="pt-safe border-b hairline bg-surface2">
          <div className="px-safe flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 text-[13.5px]">
            <span className="min-w-0 flex-1 basis-[240px] text-ink2">This proposal was changed in another window. {moved === "kept" ? "Open the map again to go on. Your drawing is kept." : "Choose another one for this drawing, or close the map and open it again."}</span>
            {moved === "kept" && (
              <button className="btn-secondary btn-sm" onClick={() => setRound((n) => n + 1)}>
                <RotateCcw size={14} /> Open again
              </button>
            )}
          </div>
        </div>
      )}
      <div ref={slot} className="min-h-0 flex-1" />
      {state !== "open" && (
        <div className="pt-safe absolute inset-0 flex flex-col items-center justify-center bg-[#090c11] px-6 text-center">
          <button className="absolute right-3 flex h-11 w-11 items-center justify-center rounded-full text-ink3 hover:bg-surface2 hover:text-ink" style={{ top: "calc(env(safe-area-inset-top) + 10px)" }} onClick={() => onClose(saved.current)} aria-label="Close">
            <X size={20} />
          </button>
          {state === "opening" ? (
            <p role="status" className="flex items-center gap-3 text-[14.5px] text-ink2">
              <Spinner size={20} className="text-red" /> Opening the map
            </p>
          ) : (
            <>
              <p role="alert" className="max-w-sm text-[15px] leading-relaxed">
                {state.failed}
              </p>
              <div className="mt-5 flex gap-2.5">
                <button className="btn-primary" onClick={() => setRound((n) => n + 1)}>
                  Try again
                </button>
                <button className="btn-secondary" onClick={() => onClose(saved.current)}>
                  Close
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {guard}
    </div>,
    document.body,
  );
}
