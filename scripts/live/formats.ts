/**
 * Asks the real API whether it accepts every answer format the app uses. The formats are taken
 * from the app's own source, so this can't go stale. A format that is too large is refused before
 * Claude writes anything, so the check costs almost nothing. It contains no customer content.
 *
 *   npx tsx scripts/live/formats.ts --out=report     (exit 0 accepted, 1 refused, 2 no key)
 *   npx tsx scripts/live/formats.ts --list           (sizes only, asks nobody)
 */
import Anthropic from "@anthropic-ai/sdk";
import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { requestSchema } from "../../src/lib/ai/engine";
import { Wire as Command } from "../../src/lib/ai/tasks/command";
import { Facts } from "../../src/lib/ai/tasks/compose";
import { DesignWire } from "../../src/lib/ai/tasks/design";
import { Out as Extract } from "../../src/lib/ai/tasks/extract";
import { LookWire } from "../../src/lib/ai/tasks/look";
import { StyleWire } from "../../src/lib/ai/tasks/style";
import { Out as Negotiate } from "../../src/lib/ai/tasks/negotiate";
import { Out as Recommend } from "../../src/lib/ai/tasks/recommend";
import { Out as Reply } from "../../src/lib/ai/tasks/reply";
import { StoryWire } from "../../src/lib/ai/tasks/story";
import { Out as Write } from "../../src/lib/ai/tasks/write";

const FORMATS: Record<string, z.ZodType> = { "compose (facts)": Facts, "story (wording)": StoryWire, "design (pages)": DesignWire, "look (pictures)": LookWire, "style (references)": StyleWire, negotiate: Negotiate, reply: Reply, command: Command, extract: Extract, recommend: Recommend, write: Write };

const schemaOf = (s: z.ZodType) => {
  const raw = z.toJSONSchema(s, { target: "draft-7" }) as Record<string, unknown>;
  delete raw.$schema;
  return requestSchema(raw);
};

async function main() {
  const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? "report";
  const formats = Object.entries(FORMATS).map(([name, s]) => ({ name, schema: schemaOf(s) }));
  if (process.argv.includes("--list")) {
    for (const f of formats) console.log(`${String(JSON.stringify(f.schema).length).padStart(7)} bytes  ${f.name}`);
    return 0;
  }
  const key = process.env.PROPOSAL_STUDIO_TEST_KEY;
  if (!key) {
    console.error("BLOCKED: the PROPOSAL_STUDIO_TEST_KEY secret is not set, so the real API was not asked.");
    return 2;
  }
  const client = new Anthropic({ apiKey: key, maxRetries: 2 });
  const rows = await Promise.all(
    formats.map(async ({ name, schema }) => {
      const started = Date.now();
      const row = { name, bytes: JSON.stringify(schema).length, accepted: false, ms: 0, requestId: null as string | null, detail: "" };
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
        const x = e as { status?: number; requestID?: string; message?: string; error?: { error?: { message?: string } } };
        Object.assign(row, { requestId: x.requestID ?? null, detail: `${x.status ?? ""} ${x.error?.error?.message ?? x.message}`.trim().slice(0, 300) });
      }
      row.ms = Date.now() - started;
      console.log(`${row.accepted ? "accepted" : "REFUSED "}  ${String(row.ms).padStart(6)} ms  ${String(row.bytes).padStart(6)} bytes  ${name}${row.accepted ? "" : `: ${row.detail}`}`);
      return row;
    }),
  );
  mkdirSync(out, { recursive: true });
  writeFileSync(`${out}/formats.json`, JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
  return rows.every((r) => r.accepted) ? 0 : 1;
}

main().then((code) => process.exit(code));
