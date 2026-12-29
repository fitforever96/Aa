import { z } from "zod";
import { extractJson, research, type AICtx } from "../engine";

/** Industry Updates: recent news that matters to commercial pest management, each with its date and source. */
export const Body = z.object({ today: z.string().max(40), region: z.string().max(80).default("") });

const Item = z.object({ title: z.string(), date: z.string(), summary: z.string(), why: z.string(), url: z.string() });
export type UpdateItem = z.infer<typeof Item> & { source: string };

const SYSTEM = `You prepare Industry Updates for an Orkin commercial account manager in the United States. Search the web for news from the last 60 days that matters to commercial pest management: rules and registrations (EPA and the states), pest pressure and outbreaks, resistance, food-safety and audit standards, and new products or methods.
Pick at most six items, the most useful ones first. Mix the subjects. If a region is given, include what concerns it.
Leave out anything without a clear date, anything older than 90 days, advertising, and tips for homeowners. Fewer good items are better than six weak ones.
Report only what the page says. Never invent a date, a figure or a source.
Finish with one JSON code block and nothing after it: {"items":[{"title":string (at most 12 words, your own),"date":"YYYY-MM-DD" (published),"summary":string (at most 45 words, plain English),"why":string (at most 25 words: what the account manager can do with it or tell a customer),"url":string (the page you read)}]}`;

const DAY = 86_400_000;
const bare = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, "").replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
const site = (u: string) => bare(u).split("/")[0];

/** Only what can be traced to a page that was really found, with a date that makes sense. Newest first. */
export function keep(items: z.infer<typeof Item>[], found: { url: string }[], today: Date): UpdateItem[] {
  const pages = new Map(found.map((s) => [bare(s.url), s.url]));
  const seen = new Set<string>();
  return items
    .flatMap((i) => {
      const url = pages.get(bare(i.url));
      const at = /^\d{4}-\d{2}-\d{2}$/.test(i.date) ? Date.parse(`${i.date}T12:00:00Z`) : NaN;
      if (!url || seen.has(url) || !(at <= today.getTime() + DAY && at >= today.getTime() - 120 * DAY) || !i.title.trim() || !i.summary.trim()) return [];
      seen.add(url);
      return [{ ...i, url, source: site(url) }];
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);
}

export async function run(ctx: AICtx, body: z.infer<typeof Body>) {
  const out = await research(ctx, SYSTEM, `Today is ${body.today}.${body.region ? ` Region: ${body.region}.` : ""} Prepare the updates.`, [], { open: true, maxUses: 6, effort: "low" });
  const parsed = z.object({ items: z.array(Item) }).safeParse(extractJson(out.answer) ?? extractJson(out.text));
  return { items: parsed.success ? keep(parsed.data.items, out.sources, new Date()) : [], searches: out.searches };
}
