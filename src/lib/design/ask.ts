import type { Asset, DesignPlan, ID, Proposal, ProposalDesign, Settings } from "../types";
import type { DesignWireT } from "../ai/tasks/design";
import type { AIMeta } from "../ai/meta";
import { aiCall } from "../client";
import { nowISO } from "../ids";
import { captionOf, mayChoose } from "../pictures";
import { unaskedName } from "../quote/brands";
import { quoteFacts } from "../quote/match";
import { storyFacts } from "../story/ai";
import { design, materialOf, planAsLaid, type Material } from ".";
import { designFonts } from "./fonts";
import { layout, loadsOf, measure, type Laid } from "./layout";
import { inOrder, orderAsked, orderProblems } from "./order";
import { adoptPlan, planProblems } from "./plan";
import type { Fonts } from "./type";
import { summaryOf } from "./units";

/** Asks Claude for a page plan, checks it, lays it out, and gives it one chance to put it right. */

/** The shape Claude writes → the plan the app keeps. Page labels are read by the customer, so they are checked. */
export function planFromWire(w: DesignWireT, p: Proposal): DesignPlan {
  const q = quoteFacts(p);
  const label = (t: string) => {
    const s = t.replace(/\s+/g, " ").trim();
    return s.length > 34 || /[\d$%!]/.test(s) || unaskedName(s, q) ? "" : s;
  };
  return {
    orientation: w.orientation,
    backdrop: w.backdrop.trim(),
    ink: w.ink.trim(),
    accent: w.accent.trim(),
    highlight: w.highlight.trim(),
    face: w.headlines,
    titleScale: w.titleScale,
    coverPhoto: w.coverPhoto.trim(),
    pages: w.pages.map((g) => ({ label: label(g.label), inverse: g.inverse, bands: g.bands.map((b) => b.columns.map((c) => ({ width: c.width, tone: c.tone, ids: c.ids.map((i) => i.trim()).filter(Boolean) })).filter((c) => c.ids.length)).filter((b) => b.length) })),
    leftOut: w.leaveOut.map((i) => i.trim()).filter(Boolean),
  };
}
export const planToWire = (d: DesignPlan): Omit<DesignWireT, "reason"> => ({ orientation: d.orientation, backdrop: d.backdrop, ink: d.ink, accent: d.accent, highlight: d.highlight, headlines: d.face, titleScale: d.titleScale, coverPhoto: d.coverPhoto, pages: d.pages.map((g) => ({ label: g.label, inverse: g.inverse, bands: g.bands.map((b) => ({ columns: b.map((c) => ({ width: Math.round(c.width), tone: c.tone, ids: c.ids })) })) })), leaveOut: d.leftOut });

/** Who reads it and what it is about. No amounts, costs or internal notes. */
function audienceOf(p: Proposal) {
  const f = storyFacts(p, p.document.sections.filter((s) => s.enabled));
  return { customer: f.customer, site: f.site, propertyType: f.propertyType, reader: f.reader, reported: f.reported, foundByTheRep: f.foundByTheRep, services: f.programs.map((x) => ({ name: x.name, kind: x.kind, schedule: x.schedule })), locations: p.portfolioSchedules.reduce((n, s) => n + s.rows.length, 0) || 1 };
}

/** A design in a few words, without anything about the customer: so the next proposal gets a look of its own. */
export function lookOf(d: DesignPlan): string {
  const cover = d.pages[0]?.bands.length === 1 ? "cover page" : `${d.pages[0]?.bands[0]?.[0]?.tone ?? "plain"} cover band`;
  return `${d.orientation}, ${d.pages.length} ${d.pages.length === 1 ? "page" : "pages"}, backdrop ${d.backdrop}, ${d.face} headlines at ${Math.round(d.titleScale * 10) / 10}, ${cover}${d.coverPhoto ? " with a photo" : ""}`;
}

/** Amounts never reach the art director. */
export const hideAmounts = (t: string) => t.replace(/\$\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d\d)?\s?(?:dollars|bucks)\b/gi, "[amount]");

const shape = (ratio: number) => (ratio > 1.15 ? "wide" : ratio < 0.87 ? "tall" : "square");

const name = (ids: ID[]) => ids.map((id) => `"${id}"`).join(" and ");

/** What is wrong with a laid out plan, in words Claude can act on. */
function pageProblems(plan: DesignPlan, laid: Laid, x: Material, fonts: Fonts): string[] {
  const out: string[] = [];
  const loads = loadsOf(x.m, x.units, plan, { fonts, ...x.limits, image: (id) => x.pictures.get(id) ?? null });
  loads.forEach((n, i) => {
    const page = `Page ${i + 1}`;
    if (n > 1.06) out.push(`${page} needs ${Math.round(n * 100)}% of a page. Move pieces to another page or give long pieces more width.`);
    else if (n < (i === loads.length - 1 ? 0.35 : 0.68)) out.push(`${page} is only ${Math.round(n * 100)}% full. Move a piece there or merge it with the page beside it.`);
  });
  laid.pages.forEach((g, i) => {
    for (const h of g.holes) if (h.gap > 0.14 && h.area > 0.05) out.push(`On page ${i + 1} the column with ${name(h.ids)} ends ${Math.round(h.gap * 100)}% of a page above the one with ${name(h.beside)} beside it, which leaves a hole. Put another piece under it, or give each a band of its own.`);
  });
  if (laid.over) out.push(`It comes to ${laid.pages.length} pages. The limit is ${x.limits.most}.`);
  return out;
}

/** Lower is better: how far the finished pages are from full, legible and within the limit. */
const strain = (laid: Laid, x: Material) => laid.pages.reduce((n, g, i) => n + Math.max(0, (i === laid.pages.length - 1 ? 0.5 : 0.8) - g.fill) + g.holes.reduce((s, h) => s + h.area * 1.3, 0), 0) + Math.abs(laid.scale - 1) * 2 + (laid.over ? 10 : 0) + (x.limits.most && laid.pages.length > x.limits.most ? 10 : 0);

/**
 * The last gaps, closed by the app: a page that stays half empty takes what follows it, as long as
 * the document gets better by it. A cover that was planned as a page of its own is left alone.
 */
export function tighten(plan: DesignPlan, x: Material, fonts: Fonts, fine: (plan: DesignPlan) => boolean = () => true): DesignPlan {
  const image = (id: ID) => x.pictures.get(id) ?? null;
  const rate = (q: DesignPlan) => strain(layout(x.m, x.units, q, { fonts, ...x.limits, image }), x);
  let best = plan;
  let cost = rate(plan);
  for (let i = plan.pages[0]?.bands.length === 1 ? 1 : 0; i < best.pages.length - 1; ) {
    const load = loadsOf(x.m, x.units, best, { fonts, ...x.limits, image })[i] ?? 1;
    const [page, next] = [best.pages[i], best.pages[i + 1]];
    const moved: DesignPlan = { ...best, pages: [...best.pages.slice(0, i), { ...page, bands: [...page.bands, next.bands[0]] }, ...(next.bands.length > 1 ? [{ ...next, bands: next.bands.slice(1) }] : []), ...best.pages.slice(i + 2)] };
    const now = load < 0.72 && fine(moved) ? rate(moved) : Infinity;
    if (now < cost - 0.03) [best, cost] = [moved, now];
    else i++;
  }
  return best;
}

export async function askDesign(o: { p: Proposal; assets: Asset[]; request: string; wishes: string[]; recent?: string[]; style?: string[]; settings: Settings; signal?: AbortSignal; fonts?: Fonts }): Promise<{ design: ProposalDesign; calls: AIMeta[] }> {
  const { p, assets, settings, signal } = o;
  const fonts = o.fonts ?? (await designFonts());
  const now = p.design ? design(p, assets, fonts) : null;
  const x = materialOf(p, assets, p.design?.plan);
  const image = (id: ID) => x.pictures.get(id) ?? null;
  const sizes = { portrait: measure(x.m, x.units, "portrait", fonts, image), landscape: measure(x.m, x.units, "landscape", fonts, image) };
  const inText = new Set(x.units.flatMap((u) => u.blocks.flatMap((b) => (b.kind === "photo" ? [b.assetId] : []))));
  // The cover the rep picked stays, whatever the pages look like.
  const picked = [p.document.options.show?.pictures?.cover, p.document.coverImageAssetId].find((id) => id && x.pictures.get(id) && !x.pictures.get(id)!.whole) ?? null;
  const free = [...x.pictures.values()].filter((i) => !i.whole && (i.asset.id === picked || mayChoose(p, i.asset))).slice(-24);
  const calls: AIMeta[] = [];
  const order = orderAsked([...(p.chat ?? []).filter((t) => t.role === "user").map((t) => t.text), o.request]);
  const ask = async (problems: string[], current: DesignPlan | null) => {
    const r = await aiCall<DesignWireT>(
      "/api/ai/design",
      {
        mode: p.design ? "revise" : "new",
        request: hideAmounts(o.request).slice(0, 60_000),
        wishes: o.wishes.slice(-20).map((w) => hideAmounts(w).slice(0, 600)),
        recent: (o.recent ?? []).slice(0, 4),
        style: (o.style ?? []).slice(0, 5),
        audience: audienceOf(p),
        most: x.limits.most,
        priceLater: x.limits.priceLater,
        program: storyFacts(p, []).programName,
        pieces: x.units.slice(0, 90).map((u) => ({ id: u.id, kind: u.kind, required: u.must, text: summaryOf(u, 420), portrait: sizes.portrait.get(u.id)!, landscape: sizes.landscape.get(u.id)! })),
        photos: free.map((i) => ({ id: i.asset.id, about: captionOf(i.asset).slice(0, 400) || "Site photo", shape: shape(i.ratio), inText: inText.has(i.asset.id), ...(i.asset.id === picked ? { picked: true } : {}) })),
        current: current ? planToWire(current) : null,
        problems,
      },
      settings,
      signal,
    );
    if (r.meta) calls.push(r.meta);
    const raw = planFromWire(r.data, p);
    if (raw.coverPhoto && (!x.pictures.has(raw.coverPhoto) || inText.has(raw.coverPhoto))) raw.coverPhoto = "";
    if (picked) raw.coverPhoto = picked;
    const withCover = raw.coverPhoto ? materialOf(p, assets, raw) : x;
    const plan = adoptPlan(raw, x.units, x.limits);
    const laid = layout(withCover.m, withCover.units, plan, { fonts, ...x.limits, image });
    const wrong = [...planProblems(raw, x.units, x.limits), ...orderProblems(plan, withCover.units, order)];
    const problemsNow = [...wrong, ...pageProblems(plan, laid, withCover, fonts)].map((t) => t.slice(0, 500)).slice(0, 20);
    return { raw, plan, material: withCover, reason: r.data.reason.trim().slice(0, 400), problems: problemsNow, strain: strain(laid, withCover) + wrong.length * 0.4 };
  };
  // The design as it is now, with the pages the rep sees.
  let best = await ask([], now && planAsLaid(now));
  if (best.problems.length && best.strain > 0.12) {
    try {
      const again = await ask(best.problems, best.raw);
      if (again.strain < best.strain) best = again;
    } catch (e) {
      // The first plan was repaired by the app and can be used; only a stop ends the turn.
      if (signal?.aborted) throw e;
    }
  }
  const allowed = (q: DesignPlan) => !orderProblems(q, best.material.units, order).length && planProblems(q, best.material.units, x.limits).length <= planProblems(best.plan, best.material.units, x.limits).length;
  const sorted = orderProblems(best.plan, best.material.units, order).length ? inOrder(best.plan, best.material.units, order) : best.plan;
  const plan = tighten(allowed(sorted) ? sorted : best.plan, best.material, fonts, (q) => !order.length || allowed(q));
  return { design: { plan, source: "ai", reason: best.reason, at: nowISO() }, calls };
}
