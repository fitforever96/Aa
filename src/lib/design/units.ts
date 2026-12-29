import type { ID, Proposal, StoryBlock } from "../types";
import { routesOf, type Route } from "../quote/understood";
import type { StoryModel } from "../story/resolve";

/**
 * The pieces a page plan arranges. Each one is a block of the document with the title that belongs to
 * it, plus two diagrams the app draws from the quote. A plan only moves pieces around: what they say
 * and what they cost is decided elsewhere.
 */
export type UnitKind = "cover" | "paragraph" | "callout" | "checks" | "steps" | "columns" | "stats" | "scope" | "bigNumber" | "photo" | "options" | "prices" | "guarantee" | "terms" | "next" | "schedules" | "sources" | "note" | "cycle" | "devices";

export interface Unit {
  id: ID;
  kind: UnitKind;
  /** The heading written above it. */
  title: { text: string; accent: string; lead: string } | null;
  label: string;
  /** The deal, whatever the rep locked and the pictures they asked for. Never left out to save space. */
  must: boolean;
  priority: 1 | 2 | 3;
  blocks: StoryBlock[];
  routes?: Route[];
}

export const COVER = "cover";
const KIND: Partial<Record<StoryBlock["kind"], UnitKind>> = { paragraph: "paragraph", callout: "callout", checks: "checks", steps: "steps", darkColumns: "columns", stats: "stats", scope: "scope", bigNumber: "bigNumber", photo: "photo", charge: "options", priceStrip: "prices", twoLists: "terms", schedules: "schedules", sources: "sources", note: "note" };

/** Devices that take turns, and small enough to draw one dot each. */
const rotating = (p: Proposal) => p.programs.flatMap((pr) => routesOf(pr)).filter((r) => r.coverage.rotates && r.coverage.groups.length > 1 && r.coverage.groups.length <= 6 && r.total <= 480);

export function unitsOf(p: Proposal, m: StoryModel): Unit[] {
  const out: Unit[] = [{ id: COVER, kind: "cover", title: null, label: "", must: true, priority: 1, blocks: [] }];
  const asked = new Set(p.document.options.show?.pictures?.use);
  let title: Unit["title"] = null;
  let label = "";
  m.blocks.forEach((b, i) => {
    if (b.kind === "heading") return void (title = { text: b.title, accent: b.accent, lead: b.lead });
    if (b.kind === "label") return void (label = b.text);
    const last = out.at(-1)!;
    if (b.kind === "charge" && last.kind === "options") return void last.blocks.push(b);
    const kind = b.role === "guarantee" ? "guarantee" : b.role === "next" ? "next" : KIND[b.kind]!;
    out.push({ id: b.kind === "charge" ? "options" : (b.id ?? `b${i}`), kind, title, label, must: b.priority === 1 || !!b.locked || (!!b.role && !["why", "summary", "sources"].includes(b.role)) || (b.kind === "photo" && asked.has(b.assetId)), priority: b.priority, blocks: [b] });
    title = null;
    label = "";
  });
  const at = out.findIndex((u) => u.kind === "scope");
  const extra: Unit[] = [];
  const turns = rotating(p);
  if (turns.length === 1) extra.push({ id: "cycle", kind: "cycle", title: null, label: "", must: false, priority: 2, blocks: [], routes: turns });
  const routes = p.programs.flatMap((pr) => routesOf(pr));
  if (routes.length > 1) extra.push({ id: "devices", kind: "devices", title: null, label: "", must: false, priority: 3, blocks: [], routes });
  out.splice(at < 0 ? out.length : at + 1, 0, ...extra);
  return out;
}

/** The units without the ones left out. A section's heading moves on to what is left of the section. */
export function withoutUnits(units: Unit[], gone: Set<ID>): Unit[] {
  const out: Unit[] = [];
  let carry: Unit["title"] = null;
  for (const u of units) {
    if (gone.has(u.id)) {
      if (u.title) carry = u.title;
      continue;
    }
    out.push(carry && !u.title && !["cycle", "devices"].includes(u.kind) && !CLOSING.has(u.kind) ? { ...u, title: carry } : u);
    if (u.kind !== "cycle" && u.kind !== "devices") carry = null;
  }
  return out;
}
/** Units that print amounts. */
export const MONEY = new Set<UnitKind>(["options", "prices", "schedules"]);
/** These bring a title of their own. */
export const CLOSING = new Set<UnitKind>(["options", "guarantee", "terms", "prices", "next", "schedules", "sources"]);

/** The words of a unit, shortened, for a plan. Amounts are never part of it. */
export function summaryOf(u: Unit, limit = 220): string {
  const b = u.blocks[0];
  const clip = (s: string) => (s.length > limit ? `${s.slice(0, limit - 1).replace(/\s+\S*$/, "")}…` : s);
  const say = (): string => {
    if (!b) return u.kind === "cycle" ? `Diagram: ${u.routes!.map((r) => `${r.total} ${r.short}, ${r.coverage.groups.length} groups taking turns`).join("; ")}` : u.kind === "devices" ? `Table of devices: ${u.routes!.map((r) => `${r.total} ${r.short}`).join(", ")}` : "Customer, program, date and contact";
    switch (b.kind) {
      case "paragraph": case "note": return b.text;
      case "callout": return `${b.title}: ${b.items?.length ? b.items.map((i) => i.title).join(", ") : b.text}`;
      case "checks": case "steps": return `${b.title}: ${b.items.map((i) => i.title).join(", ")}`;
      case "darkColumns": return `${b.title}: ${b.columns.map((c) => c.title).join(", ")}`;
      case "stats": return b.stats.map((s) => `${s.value} ${s.label}`).join(", ");
      case "scope": return b.cards.map((c) => `${c.title}, ${c.eyebrow}, ${c.bullets.length} points`).join("; ");
      case "bigNumber": return `${b.value} ${b.caption}`;
      case "photo": return [b.finding, b.caption].filter(Boolean).join(". ");
      case "priceStrip": return `${b.items.length} ${b.items.length === 1 ? "charge" : "charges"}: ${b.items.map((i) => `${i.label} (${i.caption})`).join(", ")}`;
      case "charge": return `${u.blocks.length} optional ${u.blocks.length === 1 ? "service" : "services"}`;
      case "twoLists": return `${b.left.items.length} customer responsibilities and ${b.right.items.length} exclusions`;
      case "schedules": return "Rate schedule by location";
      default: return "";
    }
  };
  return clip([u.title && [u.title.text, u.title.accent].filter(Boolean).join(" "), u.label, say()].filter(Boolean).join(" | ").replace(/\$\s?\d[\d,.]*/g, "[amount]"));
}
