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
import { fieldHandlers } from "@/lib/field/handlers";
import { openField, type FieldFrame, type FieldNote, type FieldState, type FieldView } from "@/lib/field/host";
import { copies as readCopies } from "@/lib/field/records";
import { COST } from "@/lib/field/research";
import { companionStatus, fieldOwn, fieldSetup, soon, type CompanionStatus } from "@/lib/field/setup";
import { NotesDialog } from "./NotesDialog";
import { FIELD_TOOLS, fieldHref, placeIn } from "./tools";
import { useStay } from "./useStay";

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
  // Paid research that is stopped halfway may still be on the bill, so leaving asks then too.
  const stay = useStay(unsaved || asking > 0);
  useWakeLock(asking > 0);

  /** Where the workspace is. `asked` is when the app sent it there, until it says that it arrived. */
  const at = useRef({ view, address, asked: 0 });
  const now = useRef({ engine, settings, router, view, address, stay });
  now.current = { engine, settings, router, view, address, stay };

  // It is told once which AI answers, so this waits until the app knows it. From then on nothing closes it but the rep.
  const seen = useRef(false);
  seen.current ||= engine.known && !!settings;
  const known = seen.current;
  useEffect(() => {
    if (!known || !slot.current) return;
    const { view, address } = now.current;
    at.current = { view, address, asked: Date.now() };
    setState("opening");
    setCovered(true);
    setUnsaved(false);
    let server: CompanionStatus | null = null;

    const setup = (async () => {
      const mine = fieldOwn();
      const [own, copies] = await Promise.all([mine, soon(readCopies(), {}), mine.then(async ({ companion: c }) => void (server = c && (await soon(companionStatus(c), null))))]);
      const { engine: ai, settings: s } = now.current;
      const connected = (!ai.blocked || ai.blocked === "offline") && s?.ai.researchEnabled !== false;
      return fieldSetup({ view, ai: connected ? ai.ai.name : "", own, copies, server, cost: COST });
    })();

    try {
      frame.current = openField({
        container: slot.current,
        view,
        address,
        setup,
        handlers: fieldHandlers({ settings: () => now.current.settings, server: () => server, working: (on) => setAsking((n) => n + (on ? 1 : -1)) }),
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
          now.current.stay.ask(() => now.current.router.push("/"));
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
  }, [known, round]);

  /** The workspace moved. The page's address goes along: a new step for another tool or site, the same step for the rest. */
  function follow(s: FieldState) {
    setUnsaved(s.unsaved);
    const was = at.current;
    const site = s.view === "site" ? s.address : "";
    const answers = !!was.asked && s.view === was.view;
    // It said this before it heard where the app sends it. Taken at its word it would undo the step back.
    if (was.asked && !answers && Date.now() - was.asked < 1500) return;
    // It is still looking for the address it was sent to.
    if (answers && was.address && !site) return;
    at.current = { view: s.view, address: site, asked: 0 };
    if (s.view === now.current.view && site === now.current.address) return;
    const step = !answers && (s.view !== was.view || (!!was.address && site !== was.address));
    Object.assign(now.current, { view: s.view, address: site });
    window.history[step ? "pushState" : "replaceState"](null, "", withBase(fieldHref(s.view, site)));
  }

  // The rep chose another tool in the app's menu, or went back.
  const lead = (to: { view: FieldView; address: string }) => {
    if (at.current.view === to.view && at.current.address === to.address) return;
    at.current = { ...to, asked: Date.now() };
    frame.current?.show(to.view, to.address || undefined);
  };
  useEffect(() => lead({ view, address }), [view, address]);
  // Back right after a step: the page never got to draw that step, so nothing above has changed. The address tells.
  useEffect(() => {
    const { pathname } = window.location;
    const back = () => window.location.pathname === pathname && lead(placeIn(new URLSearchParams(window.location.search)));
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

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
        title={unsaved ? "Your notes aren’t in a proposal yet" : "Leave and stop the search?"}
        footer={
          <div className="flex justify-end gap-2.5">
            <button className="btn-ghost" onClick={stay.leave}>
              {unsaved ? "Leave" : "Stop and leave"}
            </button>
            <button className="btn-primary" onClick={stay.stay}>
              Stay
            </button>
          </div>
        }
      >
        <p className="text-[14.5px] leading-relaxed text-ink2">
          {unsaved
            ? `Stay to add what you wrote${at.current.address ? ` about ${at.current.address}` : ""} to a proposal, or to copy it.`
            : `${engine.ai.name} is still searching. If you leave, the search stops, and what it has done so far may be on your bill.`}
        </p>
      </Sheet>
    </main>
  );
}
