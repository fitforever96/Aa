#!/usr/bin/env node
/**
 * Asks the real API whether it accepts each answer format the app uses. A format that is too
 * large is refused before Claude writes anything, so this costs almost nothing. Contains no
 * customer or proposal content.
 *
 *   node scripts/live/formats.mjs formats.json --out=report
 */
import Anthropic from "@anthropic-ai/sdk";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "report";
const key = process.env.PROPOSAL_STUDIO_TEST_KEY;
if (!key) {
  console.error("BLOCKED: the PROPOSAL_STUDIO_TEST_KEY secret is not set, so the real API was not asked.");
  process.exit(2);
}
const client = new Anthropic({ apiKey: key, maxRetries: 2 });
const formats = JSON.parse(readFileSync(file, "utf8"));
const rows = [];
for (const [name, schema] of Object.entries(formats)) {
  const started = Date.now();
  const row = { name, bytes: JSON.stringify(schema).length, accepted: false, ms: 0, requestId: null, detail: "" };
  try {
    const stream = client.beta.messages.stream({
      model: "claude-opus-5-5",
      max_tokens: 64,
      messages: [{ role: "user", content: "Fill in the format with empty values." }],
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    const msg = await stream.finalMessage();
    Object.assign(row, { accepted: true, requestId: stream.request_id ?? null, detail: `${msg.model}, ${msg.stop_reason}` });
  } catch (e) {
    Object.assign(row, { requestId: e.requestID ?? null, detail: `${e.status ?? ""} ${e.error?.error?.message ?? e.message}`.trim().slice(0, 300) });
  }
  row.ms = Date.now() - started;
  rows.push(row);
  console.log(`${row.accepted ? "accepted" : "REFUSED "}  ${String(row.ms).padStart(6)} ms  ${String(row.bytes).padStart(6)} bytes  ${name}${row.accepted ? "" : `: ${row.detail}`}`);
}
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/formats.json`, JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
process.exit(rows.every((r) => r.accepted) ? 0 : 1);
