/**
 * Residential against the real Claude: the app's own engine, both original documents, and cases that come with them.
 *
 *   node scripts/live/residential.mjs PRIVATE REPORT [--parallel=4] [--only=a,b]
 *
 * The folder PRIVATE holds the two Word files and cases.json, with what has to be true of each answer. It is private, and
 * so is the folder REPORT: this script prints counts only. Every answer comes from the API. There is no stand-in: without a key it stops.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DOMParser } from "@xmldom/xmldom";
import { Residential } from "../../src/lib/residential/engine.ts";
import { loadPair } from "../../src/lib/residential/sources.ts";

globalThis.DOMParser = DOMParser;
const [from, to, ...rest] = process.argv.slice(2);
const arg = (n, d) => rest.find((x) => x.startsWith(`--${n}=`))?.split("=")[1] ?? d;
const key = process.env.PROPOSAL_STUDIO_TEST_KEY;
if (!from || !to) throw new Error("usage: residential.mjs PRIVATE REPORT");
if (!key) throw new Error("PROPOSAL_STUDIO_TEST_KEY is missing. Without it nothing can be tested.");
const { cases, model = "claude-sonnet-5-6" } = JSON.parse(readFileSync(join(from, "cases.json"), "utf8"));
const pair = await loadPair(readdirSync(from).filter((n) => n.endsWith(".docx")).map((n) => new File([readFileSync(join(from, n))], n)));
mkdirSync(to, { recursive: true });

const flat = (s) => s.replace(/\s+/g, " ").trim();
const headings = (raw) => [...raw.matchAll(/^♦\uFE0F? (.+) - ([^\n-]+) - (\$[^\n]+)$/gmu)].map((m) => ({ name: m[1].trim(), code: m[2].trim(), price: m[3].trim() }));
/** What has to be true of an answer. Every entry of a case is checked, and says itself when it isn't. */
function judge(want, r) {
  const out = [], pass = (label, ok, detail = "") => out.push({ label, ok: !!ok, detail: ok ? "" : String(detail).slice(0, 600) });
  const text = flat(r.raw), found = headings(r.raw), first = r.raw.split("\n").find((l) => l.trim() && !l.startsWith("```")) ?? "";
  if (want.kind) pass(`It is: ${[want.kind].flat().join(" or ")}`, [want.kind].flat().includes(r.question ? "question" : r.actual), r.question ? "question" : r.actual);
  if (!r.question) pass("It passes the app's checks", !r.checked.errors.length, r.checked.errors.join(" "));
  if (want.services) pass(`Services and prices: ${want.services.join(", ")}`, JSON.stringify(found.map((h) => `${h.code} ${h.price}`)) === JSON.stringify(want.services), JSON.stringify(found.map((h) => `${h.code} ${h.price}`)));
  for (const s of want.has ?? []) pass(`Contains: ${s}`, text.includes(flat(s)), text);
  for (const s of want.once ?? []) pass(`Exactly once: ${s}`, text.split(flat(s)).length === 2, text.split(flat(s)).length - 1);
  for (const s of want.like ?? []) pass(`Says something like ${s}`, new RegExp(s, "i").test(r.raw), text);
  for (const s of want.never ?? []) pass(`Does not say ${s}`, !new RegExp(s, "i").test(r.raw), r.raw.match(new RegExp(s, "i"))?.[0]);
  for (const s of want.summaryNever ?? []) pass(`The summary does not say ${s}`, !new RegExp(s, "i").test(first), first);
  if (want.bullets) pass(`${want.bullets} bullets`, (r.raw.match(/^•/gm) ?? []).length === want.bullets, (r.raw.match(/^•/gm) ?? []).length);
  if (want.blocks) pass(`${want.blocks} separate documents`, (r.raw.match(/^```/gm) ?? []).length === want.blocks * 2, (r.raw.match(/^```/gm) ?? []).length / 2);
  return out;
}

const report = { model, startedAt: new Date().toISOString(), cases: [] };
async function run(c) {
  const job = new Residential(), turns = [];
  for (const t of c.turns) {
    const started = Date.now(), attempts = [];
    let r = null, error = "";
    try {
      r = await job.send(t.say, t.target ?? "auto", pair, { key, model });
      attempts.push({ raw: r.raw, errors: r.checked.errors, usage: r.usage, model: r.model });
      if (r.checked.errors.length) {
        r = await job.repair(pair, { key, model });
        attempts.push({ raw: r.raw, errors: r.checked.errors, usage: r.usage, model: r.model });
      }
    } catch (e) {
      error = `${e.kind ?? ""} ${e.message}`;
    }
    turns.push({ say: t.say, seconds: Math.round((Date.now() - started) / 1000), kind: r?.actual, question: r?.question, warnings: r?.checked.warnings, error, attempts, checks: r && !error ? judge(t.want ?? {}, r) : [{ label: "It was answered", ok: false, detail: error }] });
    if (error) break;
  }
  report.cases.push({ id: c.id, title: c.title, turns });
}
const only = arg("only", "").split(",").filter(Boolean), queue = cases.filter((c) => !only.length || only.includes(c.id));
await Promise.all(Array.from({ length: Number(arg("parallel", 4)) }, async () => { for (let c; (c = queue.shift()); ) await run(c); }));
report.finishedAt = new Date().toISOString();
const checks = report.cases.flatMap((c) => c.turns.flatMap((t) => t.checks)), answers = report.cases.flatMap((c) => c.turns.flatMap((t) => t.attempts));
report.totals = { cases: report.cases.length, requests: answers.length, repaired: report.cases.flatMap((c) => c.turns).filter((t) => t.attempts.length > 1).length, checks: checks.length, failed: checks.filter((x) => !x.ok).length, input: answers.reduce((n, a) => n + a.usage.input, 0), output: answers.reduce((n, a) => n + a.usage.output, 0) };
writeFileSync(join(to, "cases.json"), JSON.stringify(report, null, 1));
console.log(`${report.totals.cases} cases, ${report.totals.requests} answers of ${model}, ${report.totals.checks - report.totals.failed} of ${report.totals.checks} checks passed.`);
process.exit(report.totals.failed ? 1 : 0);
