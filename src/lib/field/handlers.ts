import { AIS } from "../ai/who";
import { AIError } from "../client";
import type { Settings } from "../types";
import type { Opportunity } from "./evidence";
import type { Ask, FieldHandlers, ScanAsk } from "./host";
import { FieldProblem } from "./problem";
import * as records from "./records";
import type { BidsAnswer, BidsInput, HealthAnswer, Notice } from "./records";
import { findDocuments, radarScan, siteBrief, type ResearchCtx } from "./research";
import { askCompanion, type CompanionStatus } from "./setup";
import { shelf } from "./store";
import type { FieldSearch } from "./types";

/**
 * Who answers what the workspace asks: the readers of public records, the rep's own AI, or the companion server
 * where one is set up. Nobody is put in for another one that fails, and nothing is asked twice by itself.
 */
export function fieldHandlers(app: {
  settings: () => Settings | undefined;
  /** What the companion server said it can do. Null without one. */
  server: () => CompanionStatus | null;
  /** Paid research runs, or has ended. */
  working?: (on: boolean) => void;
}): FieldHandlers {
  const paid = async <T>({ signal, onStep }: Ask, run: (ctx: ResearchCtx) => Promise<T>): Promise<T> => {
    app.working?.(true);
    try {
      return await run({ settings: app.settings(), signal, onStep, locate });
    } finally {
      app.working?.(false);
    }
  };
  /** The companion server asks the agency itself, so what it brings is of this moment. */
  const live = <T>(x: FieldSearch, signal: AbortSignal) => askCompanion(x, signal).then((answer) => ({ from: "live", ...answer }) as unknown as T);
  const bids = (input: BidsInput, signal: AbortSignal): Promise<BidsAnswer> => (app.server()?.sam ? live({ action: "bids", input }, signal) : records.bids(input, { signal }));

  const search = (x: FieldSearch, ask: Ask): Promise<unknown> => {
    const { signal } = ask;
    switch (x.action) {
      case "discover":
        return paid(ask, (ctx) => findDocuments(x.input, ctx));
      case "food":
        return records.food(x.input, { signal });
      case "health":
        // The state's list of homes for the aged is only in the copy.
        return app.server()?.field && x.input.kind !== "assisted" ? live<HealthAnswer>(x, signal) : records.health(x.input, { signal });
      case "bids":
        return bids(x.input, signal);
      case "renewals":
        return records.renewals(x.input, { signal });
      case "property":
        return records.property(x.input, { signal });
    }
  };

  /** Open federal notices for a territory, as leads of the Radar. */
  const federal = async ({ territory, days }: ScanAsk, signal: AbortSignal): Promise<Scan> => {
    const area = areaOf(territory);
    if (!area) throw new FieldProblem("Federal bids are listed by state. Enter a state, or a city and its state.");
    const { notices, warnings, from, asOf } = await bids({ ...area, days }, signal);
    return { opportunities: leadsFrom(notices, Date.now(), from === "copy" ? asOf : ""), warnings: [...warnings] };
  };

  return {
    field: search,
    us: (x, { signal }) => records.national(x, { signal }),
    site: (x, ask) => paid(ask, (ctx) => siteBrief(x, ctx)),
    radar: async (x, ask) => {
      const wanted = x.categories.includes("bid");
      if (x.onlySam) {
        if (!wanted) throw new FieldProblem("Choose federal bids, or connect your AI for the other signals.");
        return federal(x, ask.signal);
      }
      const [web, own] = await Promise.allSettled([paid(ask, (ctx) => radarScan(x, ctx)), wanted ? federal(x, ask.signal) : Promise.resolve(null)]);
      const direct = own.status === "fulfilled" ? own.value : null;
      if (web.status === "rejected") {
        if (!direct?.opportunities.length) throw web.reason;
        const why = web.reason instanceof AIError || web.reason instanceof FieldProblem ? web.reason.message : `${AIS[app.settings()?.ai.use ?? "claude"].name} couldn’t finish this search.`;
        return { ...direct, warnings: [`${why} Only the federal notices are shown.`, ...direct.warnings] };
      }
      if (!direct) return own.status === "rejected" ? { ...web.value, warnings: [...web.value.warnings, own.reason instanceof FieldProblem ? own.reason.message : "The federal notices couldn’t be read this time."] } : web.value;
      // The agency's own notice stands instead of a page about it.
      const links = new Set(direct.opportunities.flatMap((o) => o.sources.map((s) => s.url)));
      return { opportunities: [...direct.opportunities, ...web.value.opportunities.filter((o) => !o.sources.some((s) => links.has(s.url)))], warnings: [...web.value.warnings, ...direct.warnings] };
    },
    store: (x) => shelf(x),
  };
}

/** A pin for an address that only a search has named. */
async function locate(address: string, signal: AbortSignal) {
  const { site } = await records.national({ address }, { signal });
  return site && { lat: site.lat, lon: site.lon };
}

type Lead = Omit<Opportunity, "origin">;
interface Scan {
  opportunities: Lead[];
  warnings: string[];
}

const STATES = "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|PR Puerto Rico"
  .split("|")
  .flatMap((s) => [s.slice(0, 2), s.slice(3)].map((name) => ({ code: s.slice(0, 2), name: name.toLowerCase() })))
  // West Virginia ends like Virginia, so the longer name is tried first.
  .sort((a, b) => b.name.length - a.name.length);

/** "Detroit, MI" is a city and its state, "Wayne County, Michigan" is searched as the whole state. Null when no state is named. */
export function areaOf(territory: string): { state: string; city?: string } | null {
  const said = territory.toLowerCase().replace(/[.,]/g, " ").replace(/\b\d{5}\b/g, " ").replace(/\s+/g, " ").trim();
  for (const { code, name } of STATES) {
    if (said === name) return { state: code };
    if (!said.endsWith(` ${name}`)) continue;
    const before = said.slice(0, -name.length - 1);
    return /\b(?:county|counties|metro|statewide|area|region|southeast|greater)\b/.test(before) ? { state: code } : { state: code, city: before.replace(/(^|[\s-])\w/g, (c) => c.toUpperCase()) };
  }
  return null;
}

const DAY = 86_400_000;
/** Only what the Bid desk itself calls open becomes a lead. The scores are the kit's: a deadline that is near counts more. */
export function leadsFrom(notices: Notice[], now = Date.now(), copied = ""): Lead[] {
  // A notice out of the daily copy says so wherever it is shown.
  const from = copied ? `SAM.gov copy of ${new Date(`${copied}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}` : "SAM.gov";
  return notices
    .filter((n) => n.open && n.city && n.deadline)
    .map((n): Lead => ({
      id: `sam-${n.id}`,
      name: n.office || n.agency || n.title,
      category: "bid",
      address: /^\d/.test(n.address) ? n.address : "",
      city: n.city,
      date: n.posted.slice(0, 10),
      deadline: n.deadline.slice(0, 10),
      event: n.number ? `${n.title} · ${n.number}` : n.title,
      reason: n.nextStep || "Check eligibility, changes and the site visit before the deadline.",
      role: "Contracting office",
      opener: "What are the posted requirements for the site visit and written questions?",
      value: 35,
      timing: Math.max(45, 100 - Math.max(0, Math.round((Date.parse(n.deadline) - now) / DAY) - 7)),
      fit: 95,
      sources: [{ title: n.number ? `${from} · ${n.number}` : from, url: n.url, date: n.posted.slice(0, 10) }],
    }))
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!));
}
