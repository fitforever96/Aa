import { db, type StudioDB } from "../db";
import { FieldProblem, type FieldView } from "./host";
import type { FieldCopies, FieldSearch, FieldSetup } from "./types";

/**
 * What the rep set for Field Intelligence on this device, and the optional companion server. Both stay here:
 * the record is not one of the shelves, so it is in no backup. An access code is a credential, and research that
 * starts by itself is paid, so neither comes along to another device.
 */
export interface FieldOwn {
  /** "auto": research also runs when a brief opens. */
  research: "ask" | "auto";
  companion: Companion | null;
}
export interface Companion {
  url: string;
  code: string;
}
export const FIELD_OWN = "fieldsetup";
const FIRST: FieldOwn = { research: "ask", companion: null };

export async function fieldOwn(d: StudioDB = db()): Promise<FieldOwn> {
  const v = (await d.meta.get(FIELD_OWN))?.value as Partial<FieldOwn> | undefined;
  return { research: v?.research === "auto" ? "auto" : "ask", companion: v?.companion?.url && v.companion.code ? { url: v.companion.url, code: v.companion.code } : null };
}
export async function changeFieldOwn(change: Partial<FieldOwn>, d: StudioDB = db()): Promise<void> {
  await d.transaction("rw", d.meta, async () => void (await d.meta.put({ key: FIELD_OWN, value: { ...FIRST, ...(await fieldOwn(d)), ...change } })));
}

// ───────────────────────── The companion server ─────────────────────────

export const companion = async (d: StudioDB = db()): Promise<Companion | null> => (await fieldOwn(d)).companion;

/** The address as it is used. A page that came over https may only ask an address that is encrypted too, or this computer itself. */
export function companionAddress(typed: string): string {
  const say = "Enter the address as it starts, with https://.";
  let u: URL;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`);
  } catch {
    throw new FieldProblem(say);
  }
  const here = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.username || u.password || !(u.protocol === "https:" || (u.protocol === "http:" && here))) throw new FieldProblem(say);
  return (u.origin + u.pathname).replace(/\/+$/, "").replace(/\/api$/, "");
}

/** What the server says it can do. */
export interface CompanionStatus {
  /** Current federal bids, straight from SAM.gov. */
  sam: boolean;
  /** Agency records, straight from the agency. */
  field: boolean;
}

async function ask(c: Companion, path: string, init: RequestInit, signal: AbortSignal, fetchImpl: typeof fetch): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetchImpl(`${c.url}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${c.code}` }, signal, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new FieldProblem("The companion server doesn’t answer. Check its address, and that it is running.");
  }
  const said = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.status === 401 || res.status === 403) throw new FieldProblem("The companion server doesn’t accept this access code. Check it in Settings.");
  if (!said || typeof said !== "object") throw new FieldProblem("This address answers, but it isn’t the companion server.");
  if (!res.ok || said.error) throw new FieldProblem(typeof said.error === "string" && said.error.length <= 300 ? said.error : "The companion server couldn’t finish this search. Try again.");
  return said;
}

/** Whether the server is there, takes the code, and what it can do. Costs nothing. */
export async function companionStatus(c: Companion, signal: AbortSignal = AbortSignal.timeout(8000), fetchImpl: typeof fetch = fetch): Promise<CompanionStatus> {
  let said;
  try {
    said = await ask(c, "/api/status", {}, signal, fetchImpl);
  } catch (e) {
    throw e instanceof FieldProblem ? e : new FieldProblem("The companion server took too long to answer. Try again.");
  }
  if (typeof said.field !== "boolean" && typeof said.sam !== "boolean") throw new FieldProblem("This address answers, but it isn’t the companion server.");
  return { sam: said.sam === true, field: said.field === true };
}

/** One search on the companion server. Only the public search fields go there. */
export async function askCompanion(x: FieldSearch, signal: AbortSignal, d: StudioDB = db(), fetchImpl: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const c = await companion(d);
  if (!c) throw new FieldProblem("No companion server is set up. Add it in Settings.");
  return ask(c, "/api/field", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: x.action, input: x.input }) }, signal, fetchImpl);
}

// ───────────────────────── What the workspace is told ─────────────────────────

/** Nobody waits longer than this for a server or a list of copies before the workspace opens. */
export const soon = <T>(what: Promise<T>, otherwise: T, ms = 2500): Promise<T> => Promise.race([what.catch(() => otherwise), new Promise<T>((r) => setTimeout(() => r(otherwise), ms))]);

/** `ai` is empty while none is connected or while lookups on the web are switched off. */
export function fieldSetup(x: { view: FieldView; ai: string; own: FieldOwn; copies: FieldCopies; server: CompanionStatus | null; cost?: FieldSetup["cost"] }): FieldSetup {
  return {
    view: x.view,
    field: true,
    configured: !!x.ai,
    ai: x.ai,
    research: x.own.research,
    ...(x.ai && x.cost ? { cost: { ...x.cost } } : {}),
    // The workspace reads the city's open maps by itself.
    public: false,
    us: true,
    sam: !!x.copies.bids || !!x.server?.sam,
    renewals: true,
    handoff: true,
    companion: !!x.server,
    copies: x.copies,
  };
}
