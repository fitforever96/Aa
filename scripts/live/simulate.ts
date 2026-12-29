/**
 * Prepared replies for checking the test runner itself without spending anything.
 * A run that uses this file is always labeled SIMULATED and can never count as a live test.
 *
 *   npx tsx scripts/live/run.mjs --engine=simulated
 */
import type { FactsT } from "../../src/lib/ai/tasks/compose";
import { blockToWire, type BlockWireT, type StoryOutput } from "../../src/lib/ai/tasks/story";
import { factsA, factsB, factsC, factsD, id, nothing, paragraph, price, stations, term, words, wordsA, wordsB, wordsC } from "../../tests/claude";

/** The part of a browser page this file uses, so the app does not depend on the test browser. */
interface Route {
  request(): { method(): string; headers(): Record<string, string>; postData(): string | null };
  fulfill(r: { status: number; headers: Record<string, string>; body?: string }): Promise<void>;
}
interface Page {
  route(url: string, handler: (route: Route) => Promise<void>): Promise<unknown>;
}

const GOOD = ["sk", "ant", "api03", "simulated"].join("-");
let n = 0;

const after = (text: string, head: string) => text.split(head).pop() ?? "";
const customer = (text: string) => ["Harbor Point", "Lakeside", "Cedar Falls", "Northfield"].find((c) => text.includes(c)) ?? "";

/** Step one: the facts of a request. */
function factsFor(text: string): FactsT {
  const now = after(text, "REQUEST NOW:\n");
  const who = customer(text);
  if (/CURRENT PROPOSAL: none/.test(text)) {
    if (who === "Lakeside") return factsB;
    if (who === "Cedar Falls") return { ...factsC, programs: factsC.programs.map((p) => ({ ...p, quote: p.id === "p2" ? "Drain treatment monthly" : p.quote })), prices: [price("per_visit", 325, "at $325 per visit"), price("per_month", 310, "at $310 per month", { program: "p1" }), price("per_month", 525, "at $525 per month", { program: "p2" }), price("equipment_once", 4850, "Equipment is $4,850, billed once and separately", { label: "Equipment" }), price("extra_once", 0, "No other initial charge")], terms: [term("agreement_months", "11 month agreement", { value: 11 })] };
    if (who === "Northfield") return { ...factsD, devices: [stations({ status: "existing", quantity: 84, perVisit: 28, quote: "84 outside bait stations that are already there", perVisitQuote: "28 each visit" })] };
    return factsA;
  }
  const idOf = (kind: string) => new RegExp(`"id": "([^"]+)",\\s*"program": "p0",\\s*"kind": "${kind}"`).exec(text)?.[1] ?? "";
  const amount = /change the price to \$([\d,.]+) per visit/i.exec(now);
  if (amount) return nothing("Changed the price.", { prices: [price("per_visit", Number(amount[1].replace(/,/g, "")), `$${amount[1]} per visit`, { id: idOf("per_visit") })] });
  if (/two pages/i.test(now)) return nothing("Made it two pages.", { length: "two_page", wording: "all" });
  if (/customer (?:just )?(?:wrote|replied|asked)/i.test(now)) return nothing("They want every station checked at every visit for the same price. Nothing was changed.");
  if (/^correction/i.test(now.trim())) return nothing("Nothing had to change: it was already one job at $12,000.");
  return nothing("Rewrote the wording.", { wording: "some" });
}

/** Step two: the wording, or a revision of the text it was given. */
function storyFor(text: string): { reply: string; hero: StoryOutput["hero"]; blocks: BlockWireT[] } {
  const now = after(text, "REQUEST NOW:\n");
  const wire = (s: StoryOutput) => ({ reply: s.reply, hero: s.hero, blocks: s.blocks.map(blockToWire) });
  const given = /CURRENT TEXT:\n([\s\S]*?)\n\n(?:CONVERSATION SO FAR|LENGTH):/.exec(text)?.[1];
  if (!given) {
    const who = customer(text);
    if (who === "Lakeside") return wire(wordsB);
    if (who === "Cedar Falls") return wire(wordsC);
    if (who === "Northfield") return wire(words([paragraph("Mice were seen along the east wall. Orkin will keep the 84 existing exterior stations in service and inspect 28 of them at each visit."), { kind: "scope", id: id(), priority: 1, cards: [{ program: "p0", title: "Exterior station service", bullets: ["Check bait take and record activity.", "Replace bait as the label allows."] }] }]));
    return wire(wordsA);
  }
  const current = JSON.parse(given) as { hero: StoryOutput["hero"]; blocks: (BlockWireT & { locked: boolean })[] };
  const section = /SECTION REWRITE: rewrite only the block with id "([^"]+)"/.exec(text)?.[1];
  const target = current.blocks.find((b) => (section ? b.id === section : /fly light/i.test(now) ? b.kind === "scope" : /closing/i.test(now) ? b.kind === "steps" || b.kind === "checks" : b.kind === "paragraph") && !b.locked);
  const again = (b: BlockWireT): BlockWireT => {
    const { locked: _, ...rest } = b as BlockWireT & { locked?: boolean };
    if (b.kind === "scope") return { ...rest, cards: b.cards.map((c) => (/fly/i.test(c.title) ? { ...c, bullets: ["We clean each fly light and tell you what it caught."] } : c)) };
    if (b.items.length) return { ...rest, items: b.items.map((i, k) => (k ? i : { ...i, body: `${i.body.replace(/\.$/, "")}, in order.` })) };
    return { ...rest, text: `${(b.text.match(/[^.]+\./)?.[0] ?? b.text).trim()} ${section ? "The plan below covers it." : "This plan answers it directly."}` };
  };
  const extra = /two pages/i.test(now) ? [{ kind: "checks" as const, id: "", priority: "supporting" as const, title: "What you receive", text: "", accent: "", cards: [], items: [{ title: "A numbered line", body: "Every station is labeled so later findings point to one place." }, { title: "A location record", body: "The record lists each station and where it stands." }] }] : [];
  if (section) return { reply: "Rewrote that section.", hero: current.hero, blocks: target ? [again(target)] : [] };
  return { reply: "Rewrote the wording you asked about.", hero: current.hero, blocks: [...current.blocks.map((b) => (b === target ? again(b) : { ...blockToWire({ kind: "keep", id: b.id }) })), ...extra] };
}

const answerFor = (format: Record<string, unknown> | undefined, text: string) => {
  const has = (k: string) => !!format && k in (format.properties as object);
  if (has("prices")) return factsFor(text);
  if (has("blocks")) return storyFor(text);
  return null;
};

export async function simulate(page: Page, api: string) {
  await page.route(`${api}**`, async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "*", "request-id": `req_simulated_${++n}` };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const sent = req.headers();
    if ((sent["x-api-key"] ?? sent.authorization?.replace(/^Bearer /, "")) !== GOOD) return route.fulfill({ status: 401, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
    if (req.method() === "GET") return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ type: "model", id: "simulated", display_name: "Simulated", created_at: "2026-01-01T00:00:00Z" }) });
    const body = JSON.parse(req.postData() ?? "{}");
    const last = body.messages?.at(-1)?.content ?? "";
    const said: string = typeof last === "string" ? last : last.filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("\n");
    const schema = body.output_config?.format?.schema;
    const answer = answerFor(schema, said);
    const text = schema ? JSON.stringify(answer ?? {}) : body.tools ? "No lookup in a simulated run." : "ready";
    const message = { id: `msg_simulated_${n}`, type: "message", role: "assistant", model: `${body.model} (simulated)`, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } };
    if (!body.stream) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ ...message, content: [{ type: "text", text }], stop_reason: "end_turn" }) });
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    await new Promise((r) => setTimeout(r, 400));
    return route.fulfill({
      status: 200,
      headers: { ...cors, "content-type": "text/event-stream" },
      body: ev("message_start", { message }) + ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) + ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }) + ev("content_block_stop", { index: 0 }) + ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 500 } }) + ev("message_stop", {}),
    });
  });
}
