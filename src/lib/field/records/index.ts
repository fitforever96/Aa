import { fromCopy } from "../../../../field/bids.mjs";
import { fromCare } from "../../../../field/copy.mjs";
import { food as readFood } from "../../../../field/food.mjs";
import { health as readHealth } from "../../../../field/health.mjs";
import { homes as readHomes } from "../../../../field/homes.mjs";
import { national as readNational } from "../../../../field/national.mjs";
import { property as readProperty } from "../../../../field/property.mjs";
import { renewals as readRenewals } from "../../../../field/renewals.mjs";
import { FieldProblem } from "../problem";
import { askCensus, CENSUS } from "./census";
import { copy } from "./copies";
import { network, told } from "./request";
import type { BidsAnswer, BidsInput, FoodAnswer, FoodInput, HealthAnswer, HealthInput, NationalAnswer, PropertyAnswer, PropertyInput, ReadOptions, RenewalsAnswer, RenewalsInput } from "./types";

export { copies } from "./copies";
export type * from "./types";

/**
 * Public records, read on the device. The questions, checks and answers are those of the readers in field/.
 * This side only knows how a browser reaches each source: live where the source answers one, otherwise from a dated copy.
 */

const stamp = (now = Date.now()) => new Date(now).toISOString();
/** Safari before 17.4 can't join two signals, which the readers do. The way out cancels by itself, so they can do without. */
const plain = (opts: ReadOptions): ReadOptions => (typeof AbortSignal.any === "function" ? opts : { ...opts, signal: undefined });

/** Restaurants of the Detroit health department. Live. */
export async function food(input: FoodInput, opts: ReadOptions = {}): Promise<FoodAnswer> {
  const net = network(["services2.arcgis.com"], opts);
  return told("Detroit's inspection service", net, opts.signal, async () => ({ checkedAt: stamp(opts.now), from: "live" as const, ...(await readFood(input, { ...plain(opts), fetchImpl: net.fetch })) }));
}

/** Nursing homes and hospitals of CMS and Michigan's assisted living, from dated copies. Only the beds of one hospital are asked live. */
export async function health(input: HealthInput, opts: ReadOptions = {}): Promise<HealthAnswer> {
  if (input?.kind === "assisted") {
    const list = await copy("homes", opts);
    return told("The state's license list", network([], opts), opts.signal, async () => ({ checkedAt: list.retrieved, from: "copy" as const, asOf: list.date, ...readHomes(input, list) }));
  }
  const care = await copy("care", opts);
  if (typeof input?.state === "string" && input.state.trim().toUpperCase() !== care.state) throw new FieldProblem(`These records cover Michigan only. For another state, open the CMS directory under Agency links.`);
  const net = network(["data.cms.gov"], opts);
  return told("CMS", net, opts.signal, async () => {
    const answer = await readHealth(input, { ...plain(opts), fetchImpl: fromCare(care, net.fetch) });
    return { checkedAt: care.retrieved, from: "copy" as const, asOf: input.kind === "hospital" ? care.hospitalDate || care.date : care.date, ...answer };
  });
}

/** Federal notices, from the dated copy of SAM.gov's public daily file. */
export async function bids(input: BidsInput, opts: ReadOptions = {}): Promise<BidsAnswer> {
  const notices = await copy("notices", opts);
  return told("SAM.gov", network([], opts), opts.signal, async () => fromCopy(input, notices, { now: opts.now }));
}

/** Pest control contracts that end soon: federal ones from USAspending.gov, in Michigan also the City of Detroit's. Live. */
export async function renewals(input: RenewalsInput, opts: ReadOptions = {}): Promise<RenewalsAnswer> {
  const net = network(["api.usaspending.gov", "services2.arcgis.com"], opts);
  // The state's few contracts are an extra. Without their copy the search still runs.
  const state = String(input?.state).trim().toUpperCase() === "MI" ? await copy("contracts", opts).catch(() => undefined) : undefined;
  return told("USAspending.gov", net, opts.signal, async () => ({ from: "live" as const, ...(await readRenewals(input, { ...plain(opts), fetchImpl: net.fetch, state })) }));
}

/** Federally assisted apartments with their inspection score, or commercial buildings in Detroit with a city ticket. Live. */
export async function property(input: PropertyInput, opts: ReadOptions = {}): Promise<PropertyAnswer> {
  // The city's parcel table takes close to a minute on a bad day.
  const net = network(["services.arcgis.com", "services2.arcgis.com"], opts, { time: 85_000 });
  return told(input?.kind === "tickets" ? "Detroit's ticket list" : "HUD's housing list", net, opts.signal, async () => ({ from: "live" as const, ...(await readProperty(input, { ...plain(opts), fetchImpl: net.fetch })) }));
}

/** One US street address: the Census point, then the parcel of Oakland County and the mapped building where there is one. Live. */
export async function national({ address }: { address: string }, opts: ReadOptions = {}): Promise<NationalAnswer> {
  const net = network([CENSUS, "gisservices.oakgov.com", "services2.arcgis.com"], opts, { time: 15_000 });
  let silent = false;
  const read = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const to = new URL(String(url));
    if (to.hostname !== CENSUS) return net.fetch(to, init);
    try {
      // Outside a browser, and in the tests, the Census answers a normal request.
      if (opts.fetchImpl || typeof document === "undefined") {
        const res = await net.fetch(to, init);
        if (!res.ok) throw new Error(String(res.status));
        return res;
      }
      const found = await askCensus(to.searchParams.get("address") ?? "", opts.signal);
      return { ok: true, status: 200, headers: new Headers(), json: async () => found } as Response;
    } catch (e) {
      silent = true;
      throw e;
    }
  };
  return told("The Census address service", net, opts.signal, async () => {
    const answer = await readNational({ address }, { signal: plain(opts).signal, fetchImpl: read as typeof fetch });
    // No answer and no match are two things. Only the second one says something about the address.
    if (silent) throw new Error("no answer");
    return answer;
  });
}
