// The made-up proposals a preview starts with, written by the app's own functions and saved the way the app saves a backup.
// Nobody and nothing in here is real. Run it again after a change to the app: npx tsx scripts/preview/make-examples.ts
import "fake-indexeddb/auto";
import { writeFileSync } from "node:fs";
import receiving from "../../maps/examples/Receiving.json";
import perimeter from "../../maps/examples/Perimeter.json";
import { changeStatus } from "@/lib/actions";
import { composeTurn } from "@/lib/composer/run";
import { db, ensureSeeded, exportBackup, saveProposal } from "@/lib/db";
import { pretendDesktop } from "@/lib/desktop/scope";
import { revisionOf, saveMap } from "@/lib/maps/store";
import type { MapObject, MapPin, PlacementMap } from "@/lib/maps/types";
import { confirmSale, releaseHandoff } from "@/lib/ops/store";
import type { Customer, Proposal } from "@/lib/types";

// The same run makes the same file: the clock stands where it is put, and the ids are counted.
let now = 0;
const at = (time: string) => void (now = Date.parse(time));
globalThis.Date = class extends Date {
  constructor(...x: unknown[]) {
    super(...((x.length ? x : [now]) as [number]));
  }
  static now = () => now;
} as DateConstructor;
let count = 0;
crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++count).padStart(12, "0")}`;

type Contact = Pick<Customer, "contactName" | "contactTitle" | "phone" | "email">;
/** What a rep would type, and the contact as it is filled in afterwards. */
async function proposal(request: string, contact: Contact): Promise<Proposal> {
  const { proposal: p } = await composeTurn({ proposalId: null, request, attachments: [], useAI: false, length: "auto" });
  now += 60_000;
  return saveProposal({ ...p, internalNotes: "", customer: { ...p.customer, ...contact } });
}
async function draw(p: Proposal, map: PlacementMap): Promise<Proposal> {
  now += 60_000;
  return saveMap({ proposalId: p.id, expectedRevision: revisionOf(p), map });
}
/** A drawing that came with the editor, with other names on it. */
const adapted = (file: unknown, words: [string, string][], over: Partial<PlacementMap>): PlacementMap => ({ ...(JSON.parse(words.reduce((t, [a, b]) => t.replaceAll(a, b), JSON.stringify(file))) as PlacementMap), demo: false, ...over });

/** The clubhouse of The Oaks: a lobby, a laundry and a trash room. */
function clubhouse(): PlacementMap {
  const objects: MapObject[] = [];
  const pins: MapPin[] = [];
  const add = (kind: string, x: number, y: number, w: number, d: number, label = "", angle = 0) => void objects.push({ id: crypto.randomUUID(), kind, label, x, y, w, d, angle });
  const wall = (x: number, y: number, length: number, angle = 0, kind = "wall", label = "") => add(kind, x, y, length, 0.42, label, angle);
  wall(28, 0.3, 55.4), wall(0.3, 17, 33, 90), wall(55.7, 17, 33, 90);
  wall(6.5, 33.7, 12.4, 0, "window", "Front windows"), wall(15.7, 33.7, 6, 0, "door", "Front door"), wall(24.4, 33.7, 11.4, 0, "window", "Front windows"), wall(42.8, 33.7, 25.4);
  wall(30, 6.7, 12.4, 90), wall(30, 14.9, 4, 90, "door", "Laundry door"), wall(30, 18.4, 3, 90), wall(30, 22.9, 5, 90, "door", "Trash room door"), wall(30, 29.5, 8, 90), wall(42.9, 19.4, 25.6);
  add("room", 15, 17, 29, 33, "Lobby"), add("room", 43, 9.8, 25, 18.4, "Laundry"), add("room", 43, 26.6, 25, 13.6, "Trash room");
  add("counter", 5, 8, 7.5, 2.8, "Front desk", 90), add("chair", 2.3, 8, 2.4, 2.4, "Desk chair", 90);
  add("shelf", 17, 1.6, 13, 1.8, "Mailboxes"), add("sofa", 12.5, 20.5, 8, 3.2, "Sofa"), add("sofa", 12.5, 28.8, 8, 3.2, "Sofa", 180), add("round", 12.5, 24.6, 3.6, 3.6, "Table"), add("plant", 27.6, 31.4, 2.4, 2.4, "Planter"), add("plant", 2.4, 31.4, 2.4, 2.4, "Planter");
  for (let i = 0; i < 5; i++) add("machine", 34 + i * 3.4, 2.4, 2.9, 2.9, i < 3 ? "Washer" : "Dryer");
  add("sink", 53, 2.4, 3.6, 2.9, "Sink"), add("table", 43, 12, 10, 3.4, "Folding table");
  for (const [x, y] of [[34.5, 31.4], [38.8, 31.4], [43.1, 31.4], [47.4, 31.4]]) add("crate", x, y, 3.2, 3.2, "Waste bin");
  const pin = (type: string, x: number, y: number, where: string, note = "") => void pins.push({ id: crypto.randomUUID(), type, where, note, group: "", x, y });
  pin("Insect monitor", 54.2, 5.2, "Laundry, below the sink", "The office has the key for the cabinet.");
  pin("Insect monitor", 32, 5.4, "Laundry, beside the first washer");
  pin("Insect monitor", 3, 13.4, "Lobby, end of the front desk");
  pin("Multi-catch trap", 31.4, 26.6, "Trash room, right side of the door", "Keep it clear of the bins.");
  pin("Multi-catch trap", 54.4, 32.2, "Trash room, far corner");
  return { version: 1, id: "map_oaks_clubhouse", title: "The Oaks Apartments", area: "Clubhouse, first floor", width: 56, depth: 34, angle: -18, pitch: 52, demo: false, verified: false, scope: "Three monitors and two traps cover the lobby, the laundry and the trash room.", source: "Sketch", assumptions: ["Made up. Sizes are estimates."], objects, pins };
}

pretendDesktop(true);
at("2026-10-12T14:05:00Z");
await ensureSeeded();

// ── Sold in the fall, before there were maps
const cedar = await proposal("Exterior rodent service for Cedar Row Storage, a storage warehouse at 640 Sample Road, Flint, MI 48502. 24 existing exterior bait stations, all checked once a month at $165 per service for 12 months. No initial charge. Document activity and access issues after each service.", { contactName: "Robin Vale", contactTitle: "Site Manager", phone: "(810) 555-0126", email: "robin@example.com" });
at("2026-10-14T13:30:00Z");
await changeStatus(cedar.id, "sent");
at("2026-10-21T18:10:00Z");
await confirmSale(cedar.id);
now += 240_000;
await releaseHandoff(cedar.id);

// ── Apartments with two maps
at("2026-12-28T15:20:00Z");
let oaks = await proposal("General pest and rodent service for The Oaks Apartments at 75 Sample Lane, Lansing, MI 48911, 120 units. Monthly, 30 units at each service at $20 per door. Lobby, laundry and trash room, 10 minutes combined. Install 6 new exterior bait stations around Building A, and 3 insect monitors and 2 multi-catch traps in the clubhouse. Equipment is $310, billed once. No initial charge. Cockroaches were reported in the laundry.", { contactName: "Casey Lund", contactTitle: "Property Manager", phone: "(517) 555-0171", email: "casey@example.com" });
oaks = await draw(oaks, adapted(perimeter, [["Distribution hall", "Building A"], ["Loading apron", "Resident parking"], ["Delivery van", "Car"], ["Staff parking", "Visitor parking"], ["staff parking", "visitor parking"], ["loading area", "parking"], ["of the building", "of Building A"]], { id: "map_oaks_building_a", title: "The Oaks Apartments", area: "Building A, outside" }));
await draw(oaks, clubhouse());

// ── A restaurant that still needs its map
at("2026-12-29T20:15:00Z");
await proposal("Monthly rodent service for Birch Street Diner, a restaurant at 28 Sample Street, Dearborn, MI 48124. 12 existing exterior bait stations. One hour per service. The initial service is $420. Mice were reported behind the kitchen.", { contactName: "Lee Farrow", contactTitle: "Owner", phone: "(313) 555-0118", email: "lee@example.com" });

// ── A warehouse with everything done. It is the last one changed, so it is what the app opens with
at("2026-12-30T16:40:00Z");
const meridian = await proposal("Proposal for Meridian Works, a parts warehouse at 1180 Sample Parkway, Toledo, OH 43604, 18,000 square feet. Rodent and insect monitoring in the receiving suite, twice a month at $240 per service for 12 months. Install 3 new multi-catch traps and 2 insect monitors. Equipment is $180, billed once. No initial charge. Mice were reported by the receiving door. Document activity and access issues after each service.", { contactName: "Dana Marsh", contactTitle: "Warehouse Manager", phone: "(419) 555-0142", email: "dana@example.com" });
await draw(meridian, adapted(receiving, [], { id: "map_meridian_receiving", title: "Meridian Works", verified: true }));

const file = await exportBackup();
// What every copy of the app starts with is left out, and so are the settings: they are the rep's own.
for (const own of ["equipment", "historical", "capabilities", "settings"] as const) file.data[own] = [];
writeFileSync("scripts/preview/examples.json", `${JSON.stringify(file)}\n`);
for (const p of await db().proposals.toArray()) console.log(`${p.customer.name}: ${p.status}, ${p.placementMaps?.length ?? 0} maps`);
