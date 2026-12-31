"use client";

import "./field.css";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useWakeLock } from "@/components/chat/keepGoing";
import { Sheet, Spinner } from "@/components/ui";
import { withBase } from "@/lib/base";
import { useEngine, useSettings } from "@/lib/client";
import { openField, type Ask, type FieldFrame, type FieldHandlers, type FieldNote, type FieldState, type FieldView } from "@/lib/field/host";
import * as records from "@/lib/field/records";
import type { NationalAnswer, ReadOptions } from "@/lib/field/records";
import { findDocuments, radarScan, siteBrief } from "@/lib/field/research";
import { askCompanion, companionStatus, fieldOwn, fieldSetup, soon, type CompanionStatus } from "@/lib/field/setup";
import { shelf } from "@/lib/field/store";
import type { FieldSearch } from "@/lib/field/types";
import { NotesDialog } from "./NotesDialog";
import { FIELD_TOOLS, fieldHref } from "./tools";
import { useStay } from "./useStay";

/** The reader for addresses in the whole country. The workspace is told when there is none. */
const national = (records as { national?: (x: { address: string }, o: ReadOptions) => Promise<NationalAnswer> }).national;

/** What happens while the workspace opens, for each tool. */
const OPENING: Record<FieldView, string> = {
  radar: "The map and the dated records load first. Nothing is searched yet.",
  site: "The map and the property records load first. Nothing is searched yet.",
  field: "The report desk and its dated records load first. Nothing is searched yet.",
};
const FAILED = "Field Intelligence didn’t open. Check your connection and try again.";
const OFFLINE = "Field Intelligence isn’t on this device yet. Connect to the internet once, then open it again.";

/**
 * The workspace in the space the app's menu leaves. It is loaded only here. Which tool is open and at which address
 * stands in the page's own address, so Back, a reload and the menu all lead to the right place.
 */
export function FieldWorkspace({ view, address }: { view: FieldView; address: string }) {
  const engine = useEngine();
  const settings = useSettings();
  const router = useRouter();
  const slot = useRef<HTMLDivElement>(null);
  const frame = useRef<FieldFrame | null>(null);
  const [state, setState] = useState<"opening" | "open" | { failed: string }>("opening");
  const [covered, setCovered] = useState(true);
  const [round, setRound] = useState(0);
  const [asking, setAsking] = useState(0);
  const [unsaved, setUnsaved] = useState(false);
  /** Notes the rep wants in a proposal, and who waits for the answer. */
  const [review, setReview] = useState<{ note: FieldNote; done: (saved: boolean) => void } | null>(null);
  const stay = useStay(unsaved);
  useWakeLock(asking > 0);

  /** Where the workspace is. `asked` while the app sent it there and it hasn't said that it arrived. */
  const at = useRef({ view, address, asked: true });
  const now = useRef({ engine, settings, view, address, stay });
  now.current = { engine, settings, view, address, stay };

  // It is told once which AI answers, so this waits until the app knows it.
  const { known } = engine;
  useEffect(() => {
    if (!known || !slot.current) return;
    const { view, address } = now.current;
    at.current = { view, address, asked: true };
    setState("opening");
    setCovered(true);
    setUnsaved(false);
    let server: CompanionStatus | null = null;

    const setup = (async () => {
      const mine = fieldOwn();
      const [own, copies] = await Promise.all([mine, soon(records.copies(), {}), mine.then(async ({ companion: c }) => void (server = c && (await soon(companionStatus(c), null))))]);
      const { engine: ai, settings: s } = now.current;
      const connected = (!ai.blocked || ai.blocked === "offline") && s?.ai.researchEnabled !== false;
      return fieldSetup({ view, ai: connected ? ai.ai.name : "", own, copies, server });
    })();

    /** Paid work: the screen stays on while it runs. */
    const paid = async <T,>({ signal, onStep }: Ask, run: (ctx: { settings: typeof settings; signal: AbortSignal; onStep: (t: string) => void }) => Promise<T>) => {
      setAsking((n) => n + 1);
      try {
        return await run({ settings: now.current.settings, signal, onStep });
      } finally {
        setAsking((n) => n - 1);
      }
    };
    const search = (x: FieldSearch, ask: Ask): Promise<unknown> => {
      const { signal } = ask;
      if (x.action === "discover") return paid(ask, (ctx) => findDocuments(x.input, ctx));
      // The companion server asks the agencies directly. What it can't do comes from the readers in the app.
      if ((x.action === "bids" && server?.sam) || (x.action === "health" && server?.field)) return askCompanion(x, signal);
      if (x.action === "food") return records.food(x.input, { signal });
      if (x.action === "health") return records.health(x.input, { signal });
      if (x.action === "bids") return records.bids(x.input, { signal });
      return records.renewals(x.input, { signal });
    };
    const handlers: FieldHandlers = {
      field: search,
      us: national && ((x, { signal }) => national(x, { signal })),
      radar: (x, ask) => paid(ask, (ctx) => radarScan(x, ctx)),
      site: (x, ask) => paid(ask, (ctx) => siteBrief(x, ctx)),
      store: (x) => shelf(x),
    };
    try {
      frame.current = openField({
        container: slot.current,
        view,
        address,
        setup,
        handlers,
        // The dialog stays open even when the workspace stops waiting. What the rep has written there is not thrown away.
        reviewDraft: (note) =>
          new Promise((resolve) =>
            setReview({
              note,
              done: (saved) => {
                setReview(null);
                resolve(saved);
              },
            }),
          ),
        ready: () => setState("open"),
        late: () => setState({ failed: navigator.onLine === false ? OFFLINE : FAILED }),
        state: follow,
        close: () => {
          now.current.stay.ask(() => router.push("/"));
          return false;
        },
      });
    } catch (e) {
      setState({ failed: e instanceof Error ? e.message : FAILED });
    }
    return () => {
      frame.current?.();
      frame.current = null;
    };
  }, [known, round, router]);

  /** The workspace moved. The page's address goes along: a new step for another tool or site, the same step for the rest. */
  function follow(s: FieldState) {
    setUnsaved(s.unsaved);
    const was = at.current;
    const site = s.view === "site" ? s.address : "";
    at.current = { view: s.view, address: site, asked: false };
    if (s.view === now.current.view && site === now.current.address) return;
    const step = !was.asked && (s.view !== was.view || (!!was.address && site !== was.address));
    window.history[step ? "pushState" : "replaceState"](null, "", withBase(fieldHref(s.view, site)));
  }

  // The rep chose another tool in the app's menu, or went back.
  useEffect(() => {
    if (at.current.view === view && at.current.address === address) return;
    at.current = { view, address, asked: true };
    frame.current?.show(view, address || undefined);
  }, [view, address]);

  // The cover fades once and is gone. It never comes back while the workspace is open.
  const open = state === "open";
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setCovered(false), 320);
    return () => clearTimeout(t);
  }, [open]);

  const tool = FIELD_TOOLS.find((t) => t.view === view)!;
  return (
    <main className="field-room relative bg-[#0b0b0d]" aria-busy={state === "opening"}>
      <div ref={slot} className="h-full" />
      {covered && (
        <div className={clsx("absolute inset-0 flex flex-col items-center justify-center bg-[#0b0b0d] px-6 text-center transition-opacity duration-300", open && "pointer-events-none opacity-0")}>
          {typeof state === "object" ? (
            <>
              <p role="alert" className="max-w-sm text-[15px] leading-relaxed">
                {state.failed}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button className="btn-primary" onClick={() => setRound((n) => n + 1)}>
                  <RotateCcw size={16} /> Try again
                </button>
                <button className="btn-secondary" onClick={() => router.push("/")}>
                  Back to the start page
                </button>
              </div>
            </>
          ) : (
            <div role="status" className="flex flex-col items-center">
              <span className="field-lens" aria-hidden>
                <tool.icon size={26} strokeWidth={1.6} />
              </span>
              <p className="mt-6 flex items-center gap-2.5 text-[15.5px] font-semibold">
                <Spinner size={16} className="text-red" /> Opening {tool.label}
              </p>
              <p className="mt-1.5 max-w-xs text-[13.5px] leading-relaxed text-ink3">{OPENING[view]}</p>
            </div>
          )}
        </div>
      )}
      {review && <NotesDialog note={review.note} onDone={review.done} />}
      <Sheet
        open={stay.asking}
        onClose={stay.stay}
        title="Leave without your notes?"
        footer={
          <div className="flex justify-end gap-2.5">
            <button className="btn-ghost" onClick={stay.leave}>
              Leave without them
            </button>
            <button className="btn-primary" onClick={stay.stay}>
              Stay
            </button>
          </div>
        }
      >
        <p className="text-[14.5px] leading-relaxed text-ink2">What you wrote{at.current.address ? ` about ${at.current.address}` : ""} isn’t in a proposal yet. Stay, and add it to one from the inspection plan, or copy it.</p>
      </Sheet>
    </main>
  );
}
