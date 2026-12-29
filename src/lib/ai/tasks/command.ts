import { z } from "zod";
import { callJSON, type AICtx } from "../engine";
import { planningStandard } from "../prompts";
import { OpSchema } from "@/lib/commands/schema";

export const Body = z.object({ command: z.string().min(1).max(4000), summary: z.record(z.string(), z.unknown()) });

const MODELS = ["small_office", "medium_commercial", "large_industrial", "multifamily", "restaurant", "warehouse", "healthcare", "government", "campus", "exterior_only", "specialty"] as const;
const FREQS = ["one_time", "weekly", "biweekly", "twice_monthly", "monthly", "bimonthly", "quarterly", "semiannual", "annual", "five_day_weekly", "custom"] as const;
const OPS = ["set_frequency", "set_equipment_qty", "add_equipment", "set_price_override", "set_labor_rate", "set_technicians", "add_program", "add_section", "remove_section", "toggle_guarantee", "set_cover", "set_title", "rewrite", "condense", "show_price_at_rate", "explain_estimate", "hide_internal_details"] as const;

const Intake = z.object({
  propertyName: z.string().nullable(),
  model: z.enum(MODELS).nullable(),
  propertyType: z.string().nullable(),
  squareFeet: z.number().nullable(),
  buildings: z.number().nullable(),
  floors: z.number().nullable(),
  apartments: z.number().nullable(),
  apartmentsPerVisit: z.number().nullable(),
  tinCats: z.number().nullable(),
  exteriorStations: z.number().nullable(),
  technicians: z.number().nullable(),
  services: z.array(z.string()),
  activityAreas: z.array(z.string()),
  activityLevel: z.enum(["low", "moderate", "high", "severe"]).nullable(),
});

export const Out = z.object({ ops: z.array(OpSchema), intake: Intake.nullable(), explanation: z.string() });

/** One shape for every operation: a separate shape for each made the format too large for the API. */
const count = z.number().int().min(0);
export const Wire = z.object({
  ops: z.array(
    z.object({
      op: z.enum(OPS),
      program: count.describe("Position of the program, 0 = first"),
      target: z.string().describe('Equipment name or catalog id, section type, cover style, or "all"; "" when not used'),
      text: z.string().describe('New title, program name or rewriting instruction; "" when not used'),
      quantity: count.describe("Devices, technicians or pages; 0 when not used"),
      cents: count.describe("Whole cents; 0 when not used"),
      phase: z.enum(["recurring", "initial"]),
      frequency: z.enum(["none", ...FREQS]),
      visitsPerYear: count.describe("Only with custom"),
      services: z.array(z.string()),
      on: z.boolean(),
    }),
  ),
  newProperty: z.boolean().describe("True only when the instruction describes a new property or program"),
  intake: z.object({
    propertyName: z.string(),
    model: z.enum([...MODELS, "unknown"]),
    propertyType: z.string(),
    squareFeet: count,
    buildings: count,
    floors: count,
    apartments: count,
    apartmentsPerVisit: count,
    tinCats: count,
    exteriorStations: count,
    technicians: count,
    services: z.array(z.string()),
    activityAreas: z.array(z.string()),
    activityLevel: z.enum(["low", "moderate", "high", "severe", "unknown"]),
  }),
  explanation: z.string(),
});

export function fromWire(w: z.infer<typeof Wire>): z.infer<typeof Out> {
  const n = (v: number) => (v > 0 ? v : null);
  const s = (v: string) => v.trim() || null;
  const ops = w.ops.flatMap((o) => {
    const base = { op: o.op, programIndex: o.program };
    const frequency = o.frequency === "none" ? null : { kind: o.frequency, ...(o.frequency === "custom" && o.visitsPerYear ? { customVisitsPerYear: o.visitsPerYear } : {}) };
    const shaped = {
      set_frequency: { ...base, frequency },
      set_equipment_qty: { ...base, match: o.target, quantity: o.quantity },
      add_equipment: { ...base, catalogItemId: o.target, quantity: o.quantity },
      set_price_override: { ...base, phase: o.phase, cents: o.cents, lock: true },
      set_labor_rate: { op: o.op, cents: o.cents },
      set_technicians: { ...base, technicians: o.quantity },
      add_program: { op: o.op, services: o.services, frequency, name: o.text },
      add_section: { op: o.op, sectionType: o.target },
      remove_section: { op: o.op, sectionType: o.target },
      toggle_guarantee: { op: o.op, enabled: o.on },
      set_cover: { op: o.op, style: o.target },
      set_title: { op: o.op, title: o.text },
      rewrite: { op: o.op, target: o.target || "all", instruction: o.text },
      condense: { op: o.op, maxPages: o.quantity },
      show_price_at_rate: { op: o.op, cents: o.cents },
      explain_estimate: { op: o.op },
      hide_internal_details: { op: o.op },
    }[o.op];
    const r = OpSchema.safeParse(shaped);
    return r.success ? [r.data] : [];
  });
  const i = w.intake;
  return {
    ops,
    explanation: w.explanation,
    intake: w.newProperty
      ? { propertyName: s(i.propertyName), model: i.model === "unknown" ? null : i.model, propertyType: s(i.propertyType), squareFeet: n(i.squareFeet), buildings: n(i.buildings), floors: n(i.floors), apartments: n(i.apartments), apartmentsPerVisit: n(i.apartmentsPerVisit), tinCats: n(i.tinCats), exteriorStations: n(i.exteriorStations), technicians: n(i.technicians), services: i.services, activityAreas: i.activityAreas, activityLevel: i.activityLevel === "unknown" ? null : i.activityLevel }
      : null,
  };
}

const SYSTEM = `Translate the rep's plain-language instruction for a commercial pest-control proposal into structured operations.
- Use only the operation types in the schema. Do not invent values the user did not state.
- Writing/tone/design requests become "rewrite" (target a section type or "all", instruction in text) or "condense" (pages in quantity).
- "Show me the price at $X/hour" is analysis only (show_price_at_rate), not set_labor_rate.
- Money is integer cents.
- Frequencies: weekly is not every two weeks (biweekly) and not twice monthly.
- If the instruction describes a new property or program (size, devices, pests), set newProperty to true and fill intake with only the stated facts. Otherwise newProperty is false and intake is empty.
- Not given: "" for text, 0 for numbers, "unknown" or "none" for choices.
- services use these keys: general_pest, rodent, german_cockroach, american_cockroach, bed_bug, canine_bed_bug, bed_bug_heat, exterior_pest, mosquito, fly, drain, ant, bird, wildlife, exterior_baiting, interior_trapping, sewer_baiting, burrow, seasonal, consulting, stinging_insect, flea, custom.
- Section types: executive_overview, property_assessment, program_objectives, coverage, service_methodology, ipm, equipment_allocation, service_frequency, pest_specific, documentation, investment, specialty_services, portfolio_schedules, customer_responsibilities, implementation, review_milestones, triple_guarantee, reporting_capability, exclusions, authorization, conclusion, photos, floor_plans, custom.
- Cover styles: executive_charcoal, corporate_white, property_showcase.
- Equipment catalog ids: eq_tin_cat, eq_exterior_bait_station, eq_snap_trap_station, eq_glue_board, eq_fly_light, eq_pheromone_monitor, eq_rat_station_large.
- explanation: one or two plain sentences describing what will change.`;

export async function run(ctx: AICtx, body: z.infer<typeof Body>) {
  return fromWire(await callJSON(ctx, { system: `${SYSTEM}\n\n${planningStandard(ctx.memory)}`, content: `Current proposal summary: ${JSON.stringify(body.summary)}\n\nInstruction: ${body.command}`, schema: Wire, effort: "low", maxTokens: 8000 }));
}
