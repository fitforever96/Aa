import type { DesignPlan, ID } from "../types";
import { splitSentences } from "../quote/read";
import type { Unit } from "./units";

/**
 * The order somebody asked for: "They want this order: scope, schedule, pricing, reporting." Public and
 * formal bids are read against it, so it is checked and not left to taste.
 */
export type Part = "scope" | "schedule" | "pricing" | "reporting" | "equipment" | "guarantee" | "alternates" | "exclusions";

const headed = (u: Unit, re: RegExp) => re.test(u.title?.text ?? "") || u.blocks.some((b) => "title" in b && typeof b.title === "string" && re.test(b.title));
const PARTS: Record<Part, { asked: RegExp; is: (u: Unit) => boolean }> = {
  scope: { asked: /\bscope(?: of (?:work|services?))?\b|\bservices\b/i, is: (u) => u.kind === "scope" },
  schedule: { asked: /\bschedules?\b|\btiming\b|\bmilestones?\b/i, is: (u) => u.kind === "schedules" || headed(u, /schedul|timing|milestone|calendar/i) },
  pricing: { asked: /\bpric(?:e|es|ing)\b|\binvestment\b|\bcosts?\b|\brates\b/i, is: (u) => u.kind === "prices" },
  reporting: { asked: /\breport(?:s|ing)?\b|\bdocumentation\b|\brecords\b/i, is: (u) => headed(u, /report|documentation|record/i) },
  equipment: { asked: /\bequipment\b|\bdevices\b/i, is: (u) => u.kind === "devices" },
  guarantee: { asked: /\bguarantees?\b/i, is: (u) => u.kind === "guarantee" },
  alternates: { asked: /\balternates?\b|\boptions\b/i, is: (u) => u.kind === "options" },
  exclusions: { asked: /\bexclusions?\b|\bnot included\b/i, is: (u) => u.kind === "terms" },
};

/** The latest message that names an order wins. */
export function orderAsked(messages: string[]): Part[] {
  for (const text of [...messages].reverse())
    for (const s of splitSentences(text)) {
      if (!/\b(?:in|this|that|following|required|requested|same|their|the)\s+(?:\w+\s+)?(?:order|sequence)\b/i.test(s) || /\bin order to\b/i.test(s)) continue;
      const found = (Object.keys(PARTS) as Part[]).map((part) => ({ part, at: s.search(PARTS[part].asked) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
      if (found.length > 2) return found.map((x) => x.part);
    }
  return [];
}

const idsOf = (plan: DesignPlan): ID[] => plan.pages.flatMap((p) => p.bands.flatMap((b) => b.flatMap((c) => c.ids)));

/** The first piece of each part that was asked for, where the plan has it. */
function placed(plan: DesignPlan, units: Unit[], asked: Part[]) {
  const ids = idsOf(plan);
  const known = new Map(units.map((u) => [u.id, u]));
  return asked.map((part) => ({ part, at: ids.findIndex((id) => known.has(id) && PARTS[part].is(known.get(id)!)) })).filter((x) => x.at >= 0).map((x) => ({ ...x, id: ids[x.at] }));
}

export function orderProblems(plan: DesignPlan, units: Unit[], asked: Part[]): string[] {
  const list = placed(plan, units, asked);
  const wrong = list.findIndex((x, i) => i > 0 && x.at < list[i - 1].at);
  if (wrong < 0) return [];
  const [a, b] = [list[wrong - 1], list[wrong]];
  return [`The rep asked for this order: ${asked.join(", ")}. "${a.id}" (${a.part}) must come before "${b.id}" (${b.part}).`];
}

/** Puts the bands of the named parts into the order asked for. Everything else stays where it is. */
export function inOrder(plan: DesignPlan, units: Unit[], asked: Part[]): DesignPlan {
  const list = placed(plan, units, asked);
  const named = new Set(list.map((x) => x.id));
  // Two of them side by side read as neither first nor second, so each gets a band of its own.
  const shared = (b: DesignPlan["pages"][number]["bands"][number]) => b.flatMap((c) => c.ids).filter((id) => named.has(id)).length > 1;
  const pages = plan.pages.map((p) => ({ ...p, bands: p.bands.flatMap((b) => (shared(b) ? b.flatMap((c) => c.ids.map((id) => [{ ...c, width: 100, ids: [id] }])) : [b])) }));
  const spots = list.map((x) => pages.flatMap((p, i) => p.bands.flatMap((b, j) => (b.some((c) => c.ids.includes(x.id)) ? [{ i, j, band: b }] : [])))[0]);
  if (spots.some((s) => !s.i && !s.j)) return plan;
  const free = [...spots].sort((a, b) => a.i - b.i || a.j - b.j);
  free.forEach((s, n) => (pages[s.i].bands[s.j] = spots[n].band));
  return { ...plan, pages };
}
