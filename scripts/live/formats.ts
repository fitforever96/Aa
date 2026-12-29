/**
 * Asks the real API whether it accepts every answer format the app uses. The formats are taken
 * from the app's own source, so this can't go stale. A format that is too large is refused before
 * anything is written, so the check costs almost nothing. It contains no customer content.
 *
 *   npx tsx scripts/live/formats.ts --ai=claude --out=report     (exit 0 accepted, 1 refused, 2 no key)
 *   npx tsx scripts/live/formats.ts --list                       (sizes only, asks nobody)
 */
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { requestSchema } from "../../src/lib/ai/engine";
import { strict } from "../../src/lib/ai/openai";
import { AIS, type AIName } from "../../src/lib/ai/who";
import { OUTPUTS } from "../../tests/formats";

const schemaOf = (s: z.ZodType) => {
  const raw = z.toJSONSchema(s, { target: "draft-7" }) as Record<string, unknown>;
  delete raw.$schema;
  return requestSchema(raw);
};

const SAY = "Fill in the format with empty values.";
type Accepts = (schema: Record<string, unknown>) => Promise<{ requestId: string | null; detail: string }>;

function claude(apiKey: string): Accepts {
  const client = new Anthropic({ apiKey, maxRetries: 2 });
  return async (schema) => {
    const stream = client.beta.messages.stream({
      model: AIS.claude.model,
      max_tokens: 64,
      messages: [{ role: "user", content: SAY }],
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    const msg = await stream.finalMessage();
    return { requestId: stream.request_id ?? null, detail: `${msg.model}, ${msg.stop_reason}` };
  };
}

function openai(apiKey: string): Accepts {
  const client = new OpenAI({ apiKey, maxRetries: 2 });
  return async (schema) => {
    const r = await client.responses.create({ model: AIS.openai.model, input: SAY, max_output_tokens: 64, reasoning: { effort: "low" }, store: false, text: { format: { type: "json_schema", name: "answer", strict: true, schema: strict(schema) } } });
    return { requestId: r._request_id ?? null, detail: `${r.model}, ${r.status}` };
  };
}

async function main() {
  const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "report";
  const ai = (process.argv.find((a) => a.startsWith("--ai="))?.slice(5) ?? "claude") as AIName;
  const formats = Object.entries(OUTPUTS).map(([name, s]) => ({ name, schema: schemaOf(s) }));
  if (process.argv.includes("--list")) {
    for (const f of formats) console.log(`${String(JSON.stringify(f.schema).length).padStart(7)} bytes  ${f.name}`);
    return 0;
  }
  const secret = ai === "openai" ? "PROPOSAL_STUDIO_OPENAI_KEY" : "PROPOSAL_STUDIO_TEST_KEY";
  const key = process.env[secret];
  if (!key) {
    console.error(`BLOCKED: the ${secret} secret is not set, so ${AIS[ai].name} was not asked.`);
    return 2;
  }
  // A key only ever goes to the company it belongs to.
  if (!AIS[ai].isKey.test(key)) {
    console.error(`BLOCKED: the ${secret} secret doesn't hold a key from ${AIS[ai].name}, so nothing was sent.`);
    return 2;
  }
  const accepts = ai === "openai" ? openai(key) : claude(key);
  const rows = await Promise.all(
    formats.map(async ({ name, schema }) => {
      const started = Date.now();
      const row = { name, bytes: JSON.stringify(schema).length, accepted: false, ms: 0, requestId: null as string | null, detail: "" };
      try {
        Object.assign(row, { accepted: true, ...(await accepts(schema)) });
      } catch (e) {
        const x = e as { status?: number; requestID?: string; message?: string; error?: { error?: { message?: string } } };
        Object.assign(row, { requestId: x.requestID ?? null, detail: `${x.status ?? ""} ${x.error?.error?.message ?? x.message}`.replace(/sk-[\w*-]{6,}/g, "[key]").trim().slice(0, 300) });
      }
      row.ms = Date.now() - started;
      console.log(`${row.accepted ? "accepted" : "REFUSED "}  ${String(row.ms).padStart(6)} ms  ${String(row.bytes).padStart(6)} bytes  ${name}${row.accepted ? "" : `: ${row.detail}`}`);
      return row;
    }),
  );
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/formats.json`, JSON.stringify({ at: new Date().toISOString(), ai, rows }, null, 2));
  return rows.every((r) => r.accepted) ? 0 : 1;
}

main().then((code) => process.exit(code));
