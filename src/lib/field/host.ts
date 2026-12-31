import { withBase } from "../base";
import { FieldProblem } from "./problem";
import { isShelf } from "./shelves";
import type { FieldSearch, FieldSetup, FieldShelf } from "./types";

export { FieldProblem };

/**
 * Opens the Field Intelligence workspace in a frame of this app and speaks with it. The workspace is a page of its own,
 * so whatever comes from it is checked again here: who sent it, what it asks for, and how much. Only public query
 * fields pass on. No key, proposal, price or customer goes into the frame.
 *
 * It is the typed copy of field/src/host.mjs, with the same checks.
 */

export type FieldView = FieldSetup["view"];
export const VIEWS: readonly FieldView[] = ["radar", "site", "field"];

/** How a request is stopped, and what it says while it works. */
export interface Ask {
  signal: AbortSignal;
  onStep: (text: string) => void;
}
/** One free look at a public map service. */
export interface PublicRead {
  action: "permits" | "sales" | "inspections" | "detroit" | "nearby" | "water";
  input: Record<string, string | number>;
}
export interface ScanAsk {
  territory: string;
  categories: string[];
  days: number;
  geocode: boolean;
  /** Federal notices only, without the rep's AI. */
  onlySam: boolean;
}
export interface SiteAsk {
  address: string;
  geocode: boolean;
}
export type ShelfAsk = { op: "get"; key: FieldShelf } | { op: "set"; key: FieldShelf; value: unknown };
/** The rep's own observations at one site, on their way into a proposal. */
export interface FieldNote {
  site: string;
  address: string;
  notes: string;
}

export interface FieldHandlers {
  field?: (x: FieldSearch, ask: Ask) => Promise<unknown>;
  public?: (x: PublicRead, ask: Ask) => Promise<unknown>;
  us?: (x: { address: string }, ask: Ask) => Promise<unknown>;
  /** Both use the rep's own AI. */
  radar?: (x: ScanAsk, ask: Ask) => Promise<unknown>;
  site?: (x: SiteAsk, ask: Ask) => Promise<unknown>;
  store?: (x: ShelfAsk) => Promise<unknown>;
}

/** Where the rep is in the workspace. */
export interface FieldState {
  view: FieldView;
  address: string;
  /** Observations that went into no proposal yet and aren't kept on this device either. */
  unsaved: boolean;
}

export interface FieldHost {
  container: HTMLElement;
  view: FieldView;
  address?: string;
  /** What can be used here. It may still be on its way while the page loads. */
  setup: FieldSetup | Promise<FieldSetup>;
  handlers: FieldHandlers;
  /** Resolves true only when the notes are stored in a proposal. */
  reviewDraft?: (x: FieldNote, signal: AbortSignal) => Promise<boolean>;
  /** The rep closed the workspace. With false it stays, because something has to be asked first. */
  close?: () => void | false;
  /** The workspace is there and knows what it can use. */
  ready?: () => void;
  /** It didn't come. When it does later, ready follows. */
  late?: () => void;
  state?: (x: FieldState) => void;
  /** The workspace's page, on this app's own address. */
  src?: string;
}

/** Takes the workspace out again. May be called more than once. */
export type FieldFrame = (() => void) & {
  /** Another tool, or a site, without loading the page again. */
  show: (view: FieldView, address?: string) => void;
};

const CHANNEL = "intel:1";
const GENERAL = "The workspace could not complete this action. Check access and try again.";
const BUSY = "Please wait for the previous request to finish.";
const MOST_WORDS = 300;
/** Longer than that nobody waits in front of a dark page. The workspace says that it is there while it loads, so a page that is loaded and said nothing is another one. */
const PATIENCE_MS = 20_000;
const LOADED_MS = 1_000;

type Loose = Record<string, unknown>;
const object = (v: unknown): v is Loose => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, most: number): v is string => typeof v === "string" && v.length <= most;
const numeric = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("Not a request this app knows.");
}
/** The words of this app's own errors are for the rep. Anything else says nothing about its inside. */
const inWords = (e: unknown) => (e instanceof FieldProblem || (e instanceof Error && "fault" in e) ? e.message.trim().slice(0, MOST_WORDS) || GENERAL : GENERAL);

// ───────────────────────── What may cross ─────────────────────────

const SEARCHES: Record<FieldSearch["action"], readonly string[]> = {
  food: ["query", "days", "signal"],
  health: ["kind", "state", "city", "name", "zip", "ccn", "pestOnly", "sanitationOnly"],
  bids: ["state", "city", "days"],
  renewals: ["state", "city", "within"],
  property: ["kind", "state", "city", "name", "zip", "days"],
  discover: ["topic", "query", "where"],
};
const READS: Record<PublicRead["action"], readonly string[]> = {
  permits: ["days"],
  sales: ["days"],
  inspections: ["days"],
  detroit: ["address", "city", "parcelId", "lat", "lon"],
  nearby: ["lat", "lon", "parcelId"],
  water: ["lat", "lon"],
};

/**
 * How many of a kind may run next to each other. Free searches start together, paid research runs alone, and what
 * the app keeps on the device waits for neither.
 */
const AT_ONCE = { public: 3, free: 3, paid: 1, review: 1, store: 16 } as const;

/** One request of the workspace, checked and ready to run. */
interface Job {
  kind: keyof typeof AT_ONCE;
  /** It uses the rep's AI account. The same words at the same time are asked and paid once. */
  paid?: string;
  run: (ask: Ask) => Promise<unknown>;
}

function jobOf(action: unknown, input: unknown, can: FieldSetup, { handlers: to, reviewDraft }: Pick<FieldHost, "handlers" | "reviewDraft">): Job {
  check(object(input));
  const paid = (x: unknown) => JSON.stringify([action, x]);
  switch (action) {
    case "field": {
      const { action: what, input: raw } = input;
      check(to.field && typeof what === "string" && Object.hasOwn(SEARCHES, what) && object(raw));
      const search = what as FieldSearch["action"];
      check({ food: can.field, health: can.field, bids: can.sam, renewals: can.renewals, property: can.field, discover: can.configured }[search]);
      const values = Object.entries(raw);
      check(values.every(([k, v]) => SEARCHES[search].includes(k) && (text(v, 160) || typeof v === "boolean" || numeric(v))));
      const x = { action: search, input: Object.fromEntries(values) } as unknown as FieldSearch;
      return { kind: search === "discover" ? "paid" : "free", ...(search === "discover" ? { paid: paid(Object.fromEntries(values.sort(([a], [b]) => a.localeCompare(b)))) } : {}), run: (ask) => to.field!(x, ask) };
    }
    case "public": {
      const { action: what, input: raw } = input;
      check(to.public && can.public && typeof what === "string" && Object.hasOwn(READS, what) && object(raw));
      const read = what as PublicRead["action"];
      const data: PublicRead["input"] = {};
      for (const key of READS[read]) {
        const v = raw[key];
        if (v == null) continue;
        check(text(v, 160) || numeric(v));
        data[key] = v;
      }
      return { kind: "public", run: (ask) => to.public!({ action: read, input: data }, ask) };
    }
    case "us": {
      const { address } = input;
      check(to.us && can.us && text(address, 160) && address.trim());
      return { kind: "free", run: (ask) => to.us!({ address }, ask) };
    }
    case "radar": {
      const { territory, categories, days } = input;
      check(to.radar && (can.configured || can.sam) && text(territory, 160) && territory.trim().length > 1);
      check(Array.isArray(categories) && categories.length > 0 && categories.length <= 8 && categories.every((c) => text(c, 40)));
      check(numeric(days) && days >= 1 && days <= 365);
      const x: ScanAsk = { territory, categories: [...(categories as string[])], days, geocode: input.geocode === true, onlySam: input.onlySam === true || !can.configured };
      return { kind: "paid", ...(x.onlySam ? {} : { paid: paid(x) }), run: (ask) => to.radar!(x, ask) };
    }
    case "site": {
      const { address } = input;
      check(to.site && can.configured && text(address, 240) && address.trim().length >= 5);
      const x: SiteAsk = { address, geocode: input.geocode === true };
      return { kind: "paid", paid: paid(x), run: (ask) => to.site!(x, ask) };
    }
    case "handoff": {
      const { notes } = input;
      check(reviewDraft && can.handoff && text(notes, 8000) && notes.trim());
      const said = (v: unknown, most: number) => (typeof v === "string" ? v.slice(0, most) : "");
      const x: FieldNote = { address: said(input.address, 240), site: said(input.site, 160), notes: notes.trim() };
      return { kind: "review", run: async ({ signal }) => ({ ok: (await reviewDraft(x, signal)) === true }) };
    }
    case "store": {
      const { op, key, value } = input;
      check(to.store && isShelf(key) && (op === "get" || op === "set"));
      const x: ShelfAsk = op === "get" ? { op, key } : { op, key, value };
      return { kind: "store", run: () => to.store!(x) };
    }
    default:
      check(false);
  }
}

/** What the workspace is told about this app, field by field, so nothing else can slip in with it. */
function told(s: FieldSetup, { handlers: to, reviewDraft }: Pick<FieldHost, "handlers" | "reviewDraft">): FieldSetup {
  const { health, bids } = s.copies ?? {};
  const configured = s.configured === true && !!to.radar && !!to.site;
  const line = (v: unknown) => String(v ?? "").slice(0, 200);
  return {
    view: s.view,
    field: s.field === true && !!to.field,
    configured,
    ai: String(s.ai ?? "").slice(0, 40),
    research: s.research === "auto" ? "auto" : "ask",
    public: s.public === true && !!to.public,
    us: s.us === true && !!to.us,
    sam: s.sam === true && !!to.field,
    renewals: s.renewals === true && !!to.field,
    handoff: s.handoff === true && !!reviewDraft,
    ...(s.cost && configured ? { cost: { scan: line(s.cost.scan), brief: line(s.cost.brief), documents: line(s.cost.documents) } } : {}),
    companion: s.companion === true,
    copies: { ...(health ? { health: { state: health.state, date: health.date } } : {}), ...(bids ? { bids: { date: bids.date } } : {}) },
  };
}

// ───────────────────────── The conversation ─────────────────────────

/** Research that runs, and everybody who waits for it. */
interface Run {
  stop: AbortController;
  steps: Map<string, (text: string) => void>;
  said: Promise<unknown>;
}

/** Puts the workspace into the container. The function it gives back takes it out again and stops what still runs. */
export function openField(host: FieldHost): FieldFrame {
  const { container, address, setup, close, ready, late, state, src = withBase("/intelligence/index.html") } = host;
  const { origin } = window.location;
  const target = new URL(src, window.location.href);
  if (!["https:", "http:"].includes(target.protocol) || target.origin !== origin || target.username || target.password) throw new FieldProblem("Field Intelligence has to come from this app’s own address.");
  target.searchParams.set("ps", "1");

  const frame = document.createElement("iframe");
  frame.title = "Field Intelligence";
  frame.allow = "clipboard-write";
  // Kept dark from the first moment, so nothing flashes while it loads.
  frame.style.cssText = "display:block;width:100%;height:100%;border:0;background:#0b0b0d";
  frame.src = target.href;

  let gone = false;
  let heard = false;
  let can: FieldSetup | null = null;
  let at: { view: FieldView; address?: string } = { view: host.view, address };
  const calls = new Map<string, { kind: Job["kind"]; stop: AbortController }>();
  const running = new Map<string, Run>();

  const tell = (data: Loose) => void (gone || frame.contentWindow?.postMessage({ channel: CHANNEL, ...data }, origin));
  const spot = () => ({ view: at.view, ...(at.address ? { address: at.address } : {}) });
  let timer = setTimeout(() => late?.(), PATIENCE_MS);
  frame.addEventListener("load", () => {
    if (gone || heard) return;
    clearTimeout(timer);
    timer = setTimeout(() => late?.(), LOADED_MS);
  });

  function dispose() {
    if (gone) return;
    gone = true;
    clearTimeout(timer);
    window.removeEventListener("message", receive);
    // An answer nobody waits for any more isn't paid for longer than it has to be.
    for (const c of calls.values()) c.stop.abort();
    calls.clear();
    frame.remove();
  }

  /** Joins the same paid request when it runs already. It is only stopped when nobody waits for it any more. */
  function once(key: string, id: string, job: Job, step: (text: string) => void, signal: AbortSignal): Promise<unknown> {
    let run = running.get(key);
    if (!run) {
      const stop = new AbortController();
      const steps: Run["steps"] = new Map();
      const mine: Run = (run = { stop, steps, said: job.run({ signal: stop.signal, onStep: (t) => steps.forEach((f) => f(t)) }).finally(() => running.get(key) === mine && running.delete(key)) });
      running.set(key, run);
    }
    const { steps, stop, said } = run;
    steps.set(id, step);
    signal.addEventListener("abort", () => {
      steps.delete(id);
      if (steps.size) return;
      if (running.get(key)?.stop === stop) running.delete(key);
      stop.abort();
    });
    return said;
  }

  async function receive(e: MessageEvent) {
    if (gone || e.origin !== origin || !e.source || e.source !== frame.contentWindow || !object(e.data) || e.data.channel !== CHANNEL) return;
    const { id, action, input, view, address: where, unsaved, kept } = e.data;
    if (action === "ready") {
      heard = true;
      clearTimeout(timer);
      const all = await setup;
      if (gone) return;
      can = told(all, host);
      tell({ action: "configure", ...can, ...spot() });
      return ready?.();
    }
    if (action === "close") {
      if (close?.() !== false) dispose();
      return;
    }
    if (action === "state") {
      if (!VIEWS.includes(view as FieldView)) return;
      at = { view: view as FieldView, address: typeof where === "string" ? where.trim().slice(0, 240) : "" };
      return state?.({ view: at.view, address: at.address ?? "", unsaved: unsaved === true && kept !== true });
    }
    if (typeof id !== "string" || !id || id.length > 80) return;
    if (action === "cancel") {
      // The place is free at once. Whoever cancels and taps again doesn't have to wait until everything has let go.
      const call = calls.get(id);
      calls.delete(id);
      return call?.stop.abort();
    }
    if (!can || calls.has(id)) return;

    const answer = (data: Loose) => tell({ action: "result", id, ...data });
    let job: Job;
    try {
      job = jobOf(action, input, can, host);
    } catch {
      return answer({ error: GENERAL });
    }
    const alike = [...calls.values()].filter((c) => c.kind === job.kind).length;
    // The same paid question joins the one that runs, for up to four who wait.
    if (alike >= (job.paid && running.has(job.paid) ? 4 : AT_ONCE[job.kind])) return answer({ error: BUSY });

    const stop = new AbortController();
    calls.set(id, { kind: job.kind, stop });
    const step = (said: string) => void (stop.signal.aborted || (typeof said === "string" && said.trim() && tell({ action: "progress", id, text: said.trim().slice(0, 200) })));
    try {
      const result = await (job.paid ? once(job.paid, id, job, step, stop.signal) : job.run({ signal: stop.signal, onStep: step }));
      if (!stop.signal.aborted) answer({ result });
    } catch (error) {
      if (!stop.signal.aborted) answer({ error: inWords(error) });
    } finally {
      calls.delete(id);
    }
  }

  window.addEventListener("message", receive);
  try {
    container.append(frame);
  } catch (e) {
    dispose();
    throw e;
  }
  return Object.assign(dispose, {
    show(view: FieldView, where?: string) {
      at = { view, address: where };
      if (can) tell({ action: "show", ...spot() });
    },
  });
}
