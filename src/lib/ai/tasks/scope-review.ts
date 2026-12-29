import { z } from "zod";
import { callJSON, type AICtx } from "../engine";

// A narrow payload: no customer, proposal text, internal notes, rate, expense or margin values.
export const Body = z.object({
  scope: z.array(z.object({
    billing: z.enum(["one_time", "per_visit", "per_month"]),
    visits: z.number().int().min(0).max(100000),
    devices: z.number().int().nonnegative(),
    perVisit: z.number().nonnegative(),
    existing: z.boolean(),
    exteriorOnly: z.boolean()
  }).strict()).min(1).max(100),
  scenario: z.enum(["as_quoted", "all_devices", "extra_work"]),
  targetStatus: z.enum(["unknown", "below", "meets"])
}).strict();
export const Out = z.object({ finding: z.string().min(1).max(500), question: z.string().min(1).max(350) });
export type ScopeReview = z.infer<typeof Out>;

export function run(ctx: AICtx, body: z.infer<typeof Body>) {
  return callJSON(ctx, {
    system: "Review a commercial pest management quote for an internal manager. Give one short observation about coverage and a useful customer question confirming scope. A visit can cover only a subset of the total devices. Distinguish visits from billing, and proposed work from the saved quote. Never invent facts, prices, policy, approvals or promises. Keep internal targets out of the customer question. Do no financial arithmetic.",
    content: JSON.stringify(body), schema: Out, maxTokens: 1200, effort: "low"
  });
}
