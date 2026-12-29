import { describe, expect, it } from "vitest";
import { deviceKeyOf, deviceNoun, deviceTag, fits, plainName } from "@/lib/quote/devices";
import { withoutPrice } from "@/lib/quote/ledger";
import { factsOf, readFacts } from "@/lib/quote/read";
import { SEED_EQUIPMENT } from "@/lib/seed";

const read = (t: string) => factsOf(readFacts(t), "devices").map((d) => [d.count, d.device, d.status ?? null]);
const line = (name: string, location: "interior" | "exterior" = "interior", catalogItemId: string | null = null) => ({ name, location, catalogItemId });

describe("a device keeps the name the rep gave it", () => {
  it("reads each word as its own kind", () => {
    expect(read("24 exterior bait stations and 18 interior glue boards, all already on site")).toEqual([[18, "glue_board", "existing"], [24, "station", "existing"]]);
    expect(read("14 inside monitors. 18 outside stations.")).toEqual([[14, "monitor", null], [18, "station", null]]);
    expect(read("32 interior traps, 24 exterior stations and 4 fly lights")).toEqual(expect.arrayContaining([[32, "trap", null], [24, "station", null], [4, "fly_light", null]]));
    expect(read("26 tin cats inside and 60 stations outside")).toEqual([[26, "tin_cat", null], [60, "station", null]]);
    expect(read("12 insect monitors")).toEqual([[12, "insect_monitor", null]]);
    expect(read("10 interior stations")).toEqual([[10, "indoor_station", null]]);
    expect(read("40 snap traps")).toEqual([[40, "snap_trap", null]]);
  });

  it("doesn't take a verb or somebody else's device for one", () => {
    expect(read("Our technician monitors 60 stations per visit")).not.toEqual(expect.arrayContaining([expect.arrayContaining(["monitor"])]));
    expect(read("6 pheromone traps")).toEqual([]);
    expect(read("The plant monitors 12 lines")).toEqual([]);
  });

  it("prints that name, in the right number", () => {
    expect(deviceNoun("glue_board", 18)).toBe("interior glue boards");
    expect(deviceNoun("monitor", 1)).toBe("interior monitor");
    expect(deviceNoun("trap", 32)).toBe("interior traps");
    expect(deviceNoun(deviceTag(line("Bed bug monitors")), 6)).toBe("bed bug monitors");
    expect(deviceNoun(deviceTag(line("Bed bug monitors")), 1)).toBe("bed bug monitor");
    expect(deviceNoun("snare with box", 2)).toBe("snares with box");
    expect(plainName("Existing Inside Drain Covers")).toBe("interior drain cover");
  });

  it("knows a line by its catalog item or by its name", () => {
    for (const [id, key] of [["eq_tin_cat", "tin_cat"], ["eq_exterior_bait_station", "station"], ["eq_fly_light", "fly_light"], ["eq_glue_board", "insect_monitor"], ["eq_snap_trap_station", "snap_trap"]]) {
      const item = SEED_EQUIPMENT.find((e) => e.id === id)!;
      expect(deviceKeyOf(line(item.name, item.defaultLocation === "exterior" ? "exterior" : "interior", id)), id).toBe(key);
    }
    expect(deviceKeyOf(line("Interior glue boards"))).toBe("glue_board");
    expect(deviceKeyOf(line("Monitors"))).toBe("monitor");
    expect(deviceKeyOf(line("Bed bug monitors"))).toBeNull();
    expect(deviceKeyOf(line("Pheromone monitor"))).toBeNull();
  });

  it("lets a general word mean the devices already on the quote", () => {
    expect(fits("trap", "tin_cat")).toBe(true);
    expect(fits("indoor_device", "glue_board")).toBe(true);
    expect(fits("tin_cat", "trap")).toBe(false);
    expect(fits("station", "tin_cat")).toBe(false);
  });
});

describe("a name without the price next to it", () => {
  it("drops the amount and its unit, and nothing else", () => {
    for (const [said, name] of [
      ["12 interior traps, $95 per month", "12 interior traps"],
      ["12 interior traps for $95/month", "12 interior traps"],
      ["Drain treatment ($1,250.00 each visit)", "Drain treatment"],
      ["Quarterly web removal at $140", "Quarterly web removal"],
      ["Fly light service", "Fly light service"],
      ["Station check, 24 per visit", "Station check, 24 per visit"],
      ["$95", "$95"],
    ]) expect(withoutPrice(said), said).toBe(name);
  });
});
