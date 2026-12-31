import { withBase } from "@/lib/base";
import { FieldProblem } from "../problem";
import type { FieldCopies } from "../types";
import type { CareCopy, ContractsCopy, CopyIndex, HomesCopy, NoticesCopy, ReadOptions } from "./types";

/** The dated copies of agency files that answer no browser. scripts/field/copies.mjs makes them, the app publishes them with itself. */
const files = { index: "index.json", care: "care-mi.json", notices: "notices.json", homes: "homes-mi.json", contracts: "contracts-mi.json" };
type Files = { index: CopyIndex; care: CareCopy; notices: NoticesCopy; homes: HomesCopy; contracts: ContractsCopy };

const missing = {
  index: "The app's copies of the agency files couldn't be opened.",
  care: "The copy of the Medicare records isn't on this site yet. Open the CMS directory under Agency links instead.",
  homes: "The copy of the state's license list isn't on this site yet. Open the state's own search under Agency links instead.",
  contracts: "The copy of the state's contracts isn't on this site yet.",
  notices: "The copy of the federal notices isn't on this site yet. Open SAM.gov under Agency links instead.",
};

/** A copy stays the same for the day, so a second search doesn't fetch it again. */
const KEEP = 30 * 60_000;
const held = new Map<string, { at: number; data: Promise<unknown> }>();
export const forgetCopies = () => held.clear();

export async function copy<K extends keyof Files>(name: K, { signal, fetchImpl = globalThis.fetch, now = Date.now() }: ReadOptions = {}): Promise<Files[K]> {
  signal?.throwIfAborted();
  let hit = held.get(name);
  if (!hit || now - hit.at > KEEP) {
    const data = fetchImpl(withBase(`/field-data/${files[name]}`), { cache: "no-cache", credentials: "omit" }).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.json() as unknown;
    });
    hit = { at: now, data };
    held.set(name, hit);
    // A failure isn't kept: the next search tries again.
    data.catch(() => held.delete(name));
  }
  const stopped = new Promise<never>((_, no) => signal?.addEventListener("abort", () => no(signal.reason), { once: true }));
  try {
    const data = (await Promise.race([hit.data, stopped])) as Files[K];
    if (name !== "index" && !/^\d{4}-\d\d-\d\d$/.test((data as CareCopy).date)) throw new Error("no date");
    return data;
  } catch {
    signal?.throwIfAborted();
    throw new FieldProblem(typeof navigator !== "undefined" && navigator.onLine === false ? "This device is offline. Connect to the internet and search again." : missing[name]);
  }
}

/** Which copies this site has, and of what day. Nothing when there are none: that is no error, only fewer sources. */
export async function copies(opts: ReadOptions = {}): Promise<FieldCopies> {
  try {
    const { care, notices } = (await copy("index", opts)).files;
    return { ...(care?.state ? { health: { state: care.state, date: care.date } } : {}), ...(notices ? { bids: { date: notices.date } } : {}) };
  } catch {
    opts.signal?.throwIfAborted();
    return {};
  }
}
