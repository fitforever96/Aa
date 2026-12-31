// The made-up proposals of the acceptance run, as JSON on the standard output: npx tsx scripts/maps/made.ts
// Every company, address, name and price in here is invented.
import { localNew } from "../../src/lib/composer/local";
import { stampQuote } from "../../src/lib/db";
import { SEED_CAPABILITIES, SEED_EQUIPMENT } from "../../src/lib/seed";
import type { Proposal } from "../../src/lib/types";
import { settings, version } from "../../tests/helpers";

const deps = { settings, version, catalog: SEED_EQUIPMENT, capabilities: SEED_CAPABILITIES };
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const DINER = `Birch Street Diner, 218 Birch Street, Toledo, OH 43604. Contact Casey Morgan, owner. Restaurant, 4,200 sq ft with a kitchen, dining room, dry storage and one back door.
Service every two weeks for cockroaches, mice and small flies. $185 per service. Initial service $370.
Place 12 insect monitors and 4 multi-catch traps inside, included. Service 6 exterior bait stations. We treat the floor drains in the kitchen.`;
const WORKS = `Meridian Works, 900 Meridian Parkway, Dayton, OH 45402. Contact Riley Chen, facilities manager. Manufacturing building, 85,000 sq ft with two dock doors, an office and a lunch room.
Weekly service for rodents and general pests. $265 per service. Initial service $530.
Service 24 exterior bait stations and 18 multi-catch traps inside.`;
const DEPOT = `Northline Demo Packaging, 77 Harbor Road, Erie, PA 16501. Contact Sam Ortiz, plant manager. Food packaging plant, 120,000 sq ft, six dock doors.
Weekly service for rodents, flies and stored product insects. $410 per service. Initial service $820.
Service 40 exterior bait stations, 30 multi-catch traps and 10 insect light traps.`;

function make(id: string, brief: string, hours: number, change: (p: Proposal) => void = () => {}): Proposal {
  const p = localNew(brief, [], { length: "auto" }, deps).proposal;
  Object.assign(p, { id, createdAt: ago(hours + 24), updatedAt: ago(hours), wizardStep: 7 });
  p.document.preparedBy = [{ name: "Jordan Sample", title: "Account Manager", phone: "(419) 555-0142", email: "jordan@example.com" }];
  // What the rep wrote for nobody else. It must not turn up in a document or a request.
  p.internalNotes = `PRIVATE-MARGIN of ${id}: we can go down to a floor of $171.`;
  change(p);
  return stampQuote(p);
}

process.stdout.write(JSON.stringify([
  make("diner", DINER, 1),
  make("works", WORKS, 30),
  make("depot", DEPOT, 60),
  make("story", WORKS, 90, (p) => { p.customer.name = p.property.name = "Alder Creek Supply"; p.document.options.layout = "story"; p.document.options.length = "two_page"; }),
  make("classic", DEPOT, 120, (p) => { p.customer.name = p.property.name = "Cedar Falls Packaging"; p.document.options.layout = "classic"; }),
]));
