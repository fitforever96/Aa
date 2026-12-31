// Made-up answers in the exact stream format of each AI service: [ai, "search" | "sort", data][] on the standard input,
// their texts on the standard output. npx tsx scripts/field/accept/answers.ts
import { readFileSync } from "node:fs";
import { AIS, type AIName } from "../../../src/lib/ai/who";
import { searched, type Search } from "../../../tests/field-answers";

const sse = (events: [string, object][]) => events.map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`).join("");
/** The second request of a research: the evidence, sorted into the format. */
const sorted = (ai: AIName, data: unknown): string => {
  const text = JSON.stringify(data);
  if (ai === "claude")
    return sse([
      ["message_start", { message: { id: "msg_2", type: "message", role: "assistant", model: AIS.claude.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 9, output_tokens: 0 } } }],
      ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
      ["content_block_stop", { index: 0 }],
      ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }],
      ["message_stop", {}],
    ]);
  const response = { id: "resp_2", object: "response", model: AIS.openai.model, status: "completed", error: null, incomplete_details: null, output: [{ type: "message", id: "msg_2", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }], usage: { input_tokens: 9, output_tokens: 5, total_tokens: 14 } };
  return sse([["response.created", { sequence_number: 0, response: { ...response, status: "in_progress", output: [] } }], ["response.completed", { sequence_number: 1, response }]]);
};
const asks = JSON.parse(readFileSync(0, "utf8")) as [AIName, "search" | "sort", unknown][];
Promise.all(asks.map(([ai, kind, data]) => (kind === "search" ? searched[ai](data as Search).text() : sorted(ai, data)))).then((all) => process.stdout.write(JSON.stringify(all)));
