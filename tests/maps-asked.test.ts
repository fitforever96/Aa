/**
 * What reps say, and how many devices a good drawing for it may have. The number in the words is compared only when it can
 * be read in one way, because a good drawing that is refused is lost, however often the rep tries again.
 */
import { describe, expect, it } from "vitest";
import { additions, devicesAskedFor, missingShapes, wrongNumber, wronglyKeptOrLost } from "@/lib/maps/asked";

const pins = (n: number, type = "Monitor") => Array.from({ length: n }, () => ({ type }));
const sort = (text: string) => (/bait/i.test(text) ? "Bait station" : "Monitor");

describe("a good drawing is never refused because of how it was asked for", () => {
  it.each<[string, number[]]>([
  ["Put a monitor at the two receiving doors", [2]],
  ["Place a monitor in the kitchen, bar and office", [3]],
  ["Put a monitor in the 3 back rooms", [3]],
  ["Put two monitors at the north door. Two more at the south door.", [4]],
  ["Put two monitors at the north door. Two at the south door.", [4]],
  ["Put a monitor in the kitchen. Also in the bar and the office.", [3]],
  ["Add two monitors, one at the entrance", [2, 3]],
  ["Put two monitors in the kitchen, one by the back door", [2, 3]],
  ["Four monitors (two by the door, two by the sink)", [4]],
  ["4 monitors - 2 by the door, 2 by the sink", [4]],
  ["One monitor on the north wall & one on the south wall", [2]],
  ["1 monitor at the door + 1 at the window", [2]],
  ["- 4 monitors in the kitchen\n- 2 in the bar", [6]],
  ["Kitchen: 2 monitors\nBar: 3 monitors\nOffice: 1", [6]],
  ["Place 10 devices, including 4 bait stations", [10]],
  ["Kitchen with 2 floor drains and 4 insect lights", [4, 6]],
  ["Restaurant, 60 by 40. 3 floor drains behind the bar, 2 insect lights by the back door.", [5, 2]],
  ["Warehouse with 4 access points and 6 bait stations", [6]],
  ["Store with 2 points of sale and 5 monitors along the back wall", [5]],
  ["Parking lot with 6 lights and 4 bait stations", [4]],
  ["Kitchen with 3 stations and 4 monitors", [4]],
  ["2 insect light traps by the back door", [2]],
  ["Add a monitor at 10,14 and 20,14", [2]],
  ["Minimum of 4 monitors along the wall", [4, 5, 6]],
  ["The site already has 10 bait stations outside. Add 4 monitors inside.", [4, 14]],
  ["There are 10 bait stations outside now, put 4 monitors inside", [4, 14]],
  ["Put one monitor by the door and one by the window. Do the same in the office.", [4]],
  ["Put a monitor by the dumpster and mirror it on the other side", [2]],
  ["A dozen bait stations around the building", [12]],
  ["Half a dozen bait stations around the outside", [6]],
  ["Two dozen bait stations along the fence", [24]],
  ["Put a couple of monitors in the kitchen", [2, 3]],
  ["Put a monitor in the men's room and the women's room", [2]],
  ["Put a monitor in the restrooms", [2]],
  ["Place bait stations at the four corners", [4]],
  ["Place 4 bait stations, one per corner", [4]],
  ["6 monitors total, 2 in the kitchen, 2 in the bar and 2 in the storage room", [6]],
  ["2 monitors in the kitchen, 2 in the bar and 2 in storage", [6]],
  ["Put 12 bait stations around the outside: 4 on the north side, 4 on the south side, 2 on the east and 2 on the west.", [12]],
  ["12 bait stations around the building (4 north, 4 south, 2 east, 2 west)", [12]],
  ["Place 10 devices: 6 monitors and 4 bait stations", [10]],
  ["I need 6 monitors. 3 in the kitchen, 2 in the bar, 1 in the office.", [6]],
  ["Four monitors. Two at the north door. Two at the south door.", [4]],
  ["Place a monitor beside the sink, the fridge and the back door", [3]],
  ["Place a monitor beside the sink, fridge and back door", [3]],
  ["One bait station behind the dumpster, one behind the shed, one at the gate", [3]],
  ["Put 3 monitors in the kitchen and 2 in the bar", [5]],
  ["Put 3 monitors in the kitchen, 2 in the bar", [5]],
  ["Place monitor in kitchen, monitor in bar", [2]],
  ["Small cafe, 30x20, counter on the left, 2 monitors behind the counter and a fly light over the back door", [3]],
  ["Small cafe with a counter, a fridge and a sink. One monitor under the sink, one behind the fridge.", [2]],
  ["One monitor under the sink and behind the fridge", [2, 1]],
  ["Put monitors under the sink and behind the fridge", [2]],
  ["Five bait stations along the fence, starting at the gate", [5]],
  ["5 bait stations along the fence, 20 feet apart", [5]],
  ["Hotel floor with 10 rooms, a monitor in every room", [10]],
  ["Hotel floor with 10 rooms and 1 monitor per room", [10]],
  ["2 monitors in each of the 3 offices", [6]],
  ["2 monitors in the 3 offices", [2, 6]],
  ["Three monitors, spaced evenly, on the west wall", [3]],
  ["Three monitors on the west wall, spaced evenly", [3]],
  ["Three monitors on the west wall, evenly spaced and labeled", [3]],
  ["Three monitors on the west wall and draw the office door", [3]],
  ["Three monitors on the west wall. The office door is on the east side.", [3]],
  ["Put 2 monitors by the back door, not in the walkway", [2]],
  ["Put 2 monitors by the back door, please", [2]],
  ["Put 2 monitors by the back door, close to the wall", [2]],
  ["2 monitors by the back door, so nobody trips over them", [2]],
  ["Exterior: 8 bait stations. Interior: 6 monitors and 2 insect lights.", [16]],
  ["8 exterior bait stations, 6 interior monitors, 2 insect light traps", [16]],
  ["8 bait stations outside and monitors inside at both doors", [10]],
  ["We have four doors and want a monitor at all of them", [4]],
  ["Place one monitor on each side of each receiving door", [4]],
  ["One monitor on either side of the door", [2]],
  ["Bait stations 1 through 10 outside, monitors 11 through 16 inside", [16]],
  ["Two bait stations by the dumpsters", [2, 4]],
  ["One monitor near the dock doors", [1, 2, 4]],
  ["Three glue boards behind the coolers", [3]],
  ["A monitor in the northeast, northwest and southwest corners", [3]],
  ["One more monitor by the exit", [1]],
  ["Another two monitors by the exit", [2]],
  ["2 additional monitors: exit and lobby", [2]],
  ["Place a bait station every 50 feet around the building", [8]],
  ["a trap in the attic, a trap in the basement and two on the roof", [4]],
  ["3 multi-catch traps along the dock wall, plus a bait station at both ends outside", [5]],
  ["0 monitors, just the floor plan", [0]],
  ["No monitors yet, just the floor plan", [0]],
  ["Floor plan only: 40x30 with two doors", [0]],
  ["4 monitors inside / 6 bait stations outside", [10]],
  ["4 monitors inside; 6 bait stations outside", [10]],
  ["Two rows of five bait stations", [10]],
  ["A row of five bait stations along the back and another row along the front", [10]],
  ["Five bait stations along the back and the same along the front", [10]],
  ["Five bait stations along the back and front", [5, 10]],
  ["Ten bait stations split between the front and the back", [10]],
  ["Ten bait stations, half in front and half in back", [10]],
  ["Ten bait stations, 6 front 4 back", [10]],
  ["Ten bait stations with 6 in front and 4 in back", [10]],
  ["Three fly lights, two in the kitchen and one in the dining room", [3]],
  ["Three fly lights: kitchen, dining room, bar", [3]],
  ["1 fly light in the kitchen and dining room", [1, 2]],
  ["Put station 5 by the gate and add two more bait stations", [3, 2]],
  ["Zwei Monitore an der Tür", [2]],
  ["Pon dos monitores junto a la puerta y uno en la cocina", [3]],
  ["Dos trampas en la cocina, two monitors in the bar", [4]],
  ])("%s", (text, good) => {
    for (const n of good) expect(wrongNumber(text, pins(n, sort(text)))).toBeNull();
  });
});

describe("a clear number is held to", () => {
  it.each<[string, number]>([
    ["Place four monitors along the north wall", 4],
    ["Add two monitors by the sink", 2],
    ["Two monitors at the door and two at the window", 4],
    ["Put 3 monitors in the kitchen and 2 in the bar", 5],
    ["A monitor by the front door, another by the back door, and one in the office", 3],
    ["8 exterior bait stations, 6 interior monitors and 3 insect light traps", 17],
    ["Warehouse 200 x 100 ft with four dock doors. Twenty-four bait stations around the building, 50 feet apart.", 24],
    ["Small cafe, 30x20, counter on the left, 2 monitors behind the counter and a fly light over the back door", 3],
    ["row of 5 monitors from 5,3 to 40,3", 5],
  ])("%s", (text, n) => {
    expect(devicesAskedFor(text)).toBe(n);
    expect(wrongNumber(text, pins(n - 1))).toBe(n);
  });

  it("one device too many counts only when every device was one of those", () => {
    expect(wrongNumber("Add two monitors by the sink", pins(3))).toBe(2);
    expect(wrongNumber("Add two monitors by the sink", [...pins(2), { type: "Zapper" }])).toBeNull();
  });
});

describe("doors, racks and tables that were asked for", () => {
  const shapes = (kinds: Record<string, number>) => Object.entries(kinds).flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind })));
  it.each<[string, Record<string, number>]>([
    ["Walk-in cooler with 5 glass doors and a rack with 6 shelves", { fridge: 1, rack: 1 }],
    ["A reach-in cooler with 3 doors behind the counter", { fridge: 1, counter: 1 }],
    ["Truck with 2 rear doors next to the dock", { car: 1 }],
    ["Prep counter with 2 sinks", { counter: 1 }],
    ["Two rows of 10 racks", { rack: 2 }],
    ["3 aisles of pallet racks", { rack: 2 }],
    ["Each office has 2 desks", { desk: 1 }],
    ["About 12 tables", { table: 9 }],
    ["The bar already has 3 doors, draw the kitchen only", { door: 1 }],
    ["Three rows of racks in the middle", { rack: 12 }],
    ["Six tables along the window", { round: 6 }],
  ])("%s: passes", (text, drawn) => expect(missingShapes(text, shapes(drawn))).toBeNull());

  it.each<[string, Record<string, number>, object]>([
    ["Put two receiving doors on the north wall", { door: 1 }, { name: "doors", asked: 2, got: 1 }],
    ["A warehouse with four dock doors", { door: 3 }, { name: "doors", asked: 4, got: 3 }],
    ["Dining room, 12 tables", { table: 6, round: 4 }, { name: "tables", asked: 12, got: 10 }],
    ["Three rows of racks in the middle", { rack: 2 }, { name: "racks", asked: 3, got: 2 }],
  ])("%s: one is missing", (text, drawn, says) => expect(missingShapes(text, shapes(drawn))).toEqual(says));
});

describe("points that go or stay in a change", () => {
  const plan = ["Monitor", "Monitor", "Monitor", "Bait station"].map((type) => ({ type }));
  const check = (text: string, kept: number[], still = kept) => wronglyKeptOrLost(text, plan, new Set(kept), new Set(still));
  it.each<[string, number[], number[]?]>([
    ["We don't need the one by the sink", [1, 2, 3]],
    ["The kitchen doesn’t need monitors anymore", [3, 4]],
    ["There should be 3 devices here", [1, 2, 4]],
    ["Make the plan 30 by 20 feet", [1, 2]],
    ["The bar is closed now", [1, 2, 3]],
    ["Move monitor 3 to the door, the bait station isn't needed", [1, 2, 3], [1, 2]],
    ["Remove monitor 2 and put it by the door", [1, 2, 3, 4], [1, 3, 4]],
    ["Remove monitor 2 from group A", [1, 2, 3, 4]],
    ["Remove the label of monitor 2", [1, 2, 3, 4]],
    ["Swap monitor 1 for a bait station", [2, 3, 4]],
    ["Get rid of the monitors", [4]],
    ["Two monitors are enough", [1, 2, 4]],
  ])("%s: passes", (text, kept, still) => expect(check(text, kept, still)).toBeNull());

  it("what can only be read in one way is held to", () => {
    expect(check("Remove monitor 2", [1, 2, 3, 4])).toEqual({ stayed: 2 });
    expect(check("Please move monitor 3 to the right side of the entrance", [1, 2, 3], [1, 2])).toEqual({ lost: 4 });
    expect(check("Rotate the desk and add two monitors by the sink", [1, 2, 4])).toEqual({ lost: 3 });
  });

  it("only the part of a change that adds devices is counted", () => {
    expect(devicesAskedFor(additions("Move point 3 beside the closest door and add two monitors by the sink"))).toBe(2);
    expect(devicesAskedFor(additions("Remove 2 monitors and 1 trap"))).toBeNull();
    expect(devicesAskedFor(additions("Put the two monitors closer to the door"))).toBeNull();
    expect(additions("Replace the trap with two monitors")).toBe("");
  });
});
