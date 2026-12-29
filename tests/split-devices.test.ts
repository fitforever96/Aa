import { describe, expect, it } from "vitest";
import { applyFacts } from "@/lib/composer/facts";
import { chargesOf } from "@/lib/quote/charges";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "@/lib/seed";
import { settings, version } from "./helpers";
import { detail, facts, price, program, stations } from "./claude";

const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES };
type Device = ReturnType<typeof stations>;
const light = (quantity: number, status: Device["status"], quote: string) => stations({ kind: "insect_light_trap", name: "Fly light", location: "interior", quantity, status, quote });
const station = (quantity: number, status: Device["status"], quote: string) => stations({ quantity, status, quote });

/** What the job holds after Claude listed the devices in this way. */
const job = (request: string, devices: Device[], ...prices: ReturnType<typeof price>[]) => {
  const read = facts({ details: [detail("customer", "Elm Street Storage")], programs: [program({ id: "p0", name: "Service", frequency: "monthly", quote: "Monthly" })], devices, prices: [price("per_visit", 285, "$285 per visit"), ...prices] });
  const { proposal } = applyFacts(read, null, deps, { request, earlier: [], files: [], lookup: null, unreadable: false, pictures: [] });
  return { devices: proposal.programs.flatMap((pr) => pr.equipment.map((e) => [e.quantity, e.status ?? "not stated"])).sort(), charges: chargesOf(proposal).map((c) => [c.label, c.cents]) };
};

describe("devices that are partly new", () => {
  it("the count the rep gave stays, also when Claude lists the new ones and the rest apart", () => {
    const r = job("Elm Street Storage. 4 fly lights. Monthly at $285 per visit. Plus three new fly lights at $620 each.", [light(3, "new", "three new fly lights"), light(1, "existing", "")], price("equipment_each", 620, "three new fly lights at $620 each", { label: "New fly light" }));
    expect(r.devices).toEqual([[4, "not stated"]]);
    expect(r.charges).toContainEqual(["3 new fly lights", 186000]);
  });

  it("new and existing ones keep their own numbers when the rep gave both", () => {
    expect(job("Elm Street Storage. 4 fly lights, 3 new and 1 existing. Monthly at $285 per visit.", [light(3, "new", "3 new"), light(1, "existing", "1 existing")]).devices).toEqual([[1, "existing"], [3, "new"]]);
    expect(job("Elm Street Storage. 12 new exterior stations and 20 existing exterior stations. Monthly at $285 per visit.", [station(12, "new", "12 new exterior stations"), station(20, "existing", "20 existing exterior stations")]).devices).toEqual([[12, "new"], [20, "existing"]]);
  });

  it("replacing some of them doesn't change how many there are", () => {
    expect(job("Elm Street Storage. 120 exterior stations, replace 10 of the 120. Monthly at $285 per visit.", [station(110, "existing", "120 exterior stations"), station(10, "replacement", "replace 10 of the 120")]).devices).toEqual([[10, "replacement"], [110, "existing"]]);
  });
});
