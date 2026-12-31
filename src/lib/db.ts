import { STORE } from "./preview";
import Dexie, { type Table } from "dexie";
import { commercialKey } from "./quote/key";
import type {
  Asset,
  AssumptionVersion,
  Customer,
  EquipmentItem,
  HistoricalPrice,
  KnowledgeDoc,
  Proposal,
  ProposalVersion,
  Settings,
  VerifiedCapability,
} from "./types";
import { DEFAULT_ASSUMPTIONS, cloneAssumptions } from "./engine/assumptions";
import { DEFAULT_EXCLUSIONS, EARLIER_CAPABILITY_TEXT, EARLIER_EXCLUSIONS, SEED_CAPABILITIES, SEED_EQUIPMENT, SEED_HISTORICAL, defaultSettings } from "./seed";
import { nowISO, uid } from "./ids";
import { PRIVATE_PREFIXES, RESEARCH_PREFIXES } from "./private";
import { withNotesOf } from "./field/noteText";
import { SHELF_PREFIX, shelvesFrom } from "./field/shelves";
import { STARTING_RATE } from "./engine/labor";

/**
 * Local persistence (IndexedDB via Dexie). Data stays on this device. It is not
 * cloud-synchronized and not encrypted at rest beyond what the OS/browser provides.
 */
export class StudioDB extends Dexie {
  proposals!: Table<Proposal, string>;
  versions!: Table<ProposalVersion, string>;
  customers!: Table<Customer, string>;
  equipment!: Table<EquipmentItem, string>;
  historical!: Table<HistoricalPrice, string>;
  capabilities!: Table<VerifiedCapability, string>;
  knowledge!: Table<KnowledgeDoc, string>;
  assets!: Table<Asset, string>;
  assumptionVersions!: Table<AssumptionVersion, string>;
  settings!: Table<Settings, string>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor(name = STORE) {
    super(name);
    this.version(1).stores({
      proposals: "id, status, updatedAt, customerId, kind",
      versions: "id, proposalId, createdAt, [proposalId+versionNumber]",
      customers: "id, name, updatedAt",
      equipment: "id, category, approvalStatus",
      historical: "id, customer, category, status",
      capabilities: "id, kind, status",
      knowledge: "id, uploadedAt",
      assets: "id, proposalId, kind",
      assumptionVersions: "id, effectiveDate, createdAt",
      settings: "id",
      meta: "key",
    });
  }
}

let _db: StudioDB | null = null;
export function db(): StudioDB {
  if (!_db) _db = new StudioDB();
  return _db;
}
/** Test hook. */
export function setDB(d: StudioDB) {
  _db = d;
}

export async function ensureSeeded(d: StudioDB = db()): Promise<void> {
  const seeded = await d.meta.get("seeded_v1");
  if (seeded) return migrate(d);
  await d.transaction("rw", [d.equipment, d.historical, d.capabilities, d.assumptionVersions, d.settings, d.meta], async () => {
    const version: AssumptionVersion = { id: uid("asv"), effectiveDate: nowISO().slice(0, 10), createdAt: nowISO(), note: "Starting values. Save your own hourly sell rate in Settings.", assumptions: cloneAssumptions(DEFAULT_ASSUMPTIONS) };
    await d.assumptionVersions.add(version);
    if (!(await d.settings.get("settings"))) await d.settings.put(defaultSettings(version.id));
    await d.equipment.bulkPut(SEED_EQUIPMENT);
    await d.historical.bulkPut(SEED_HISTORICAL);
    await d.capabilities.bulkPut(SEED_CAPABILITIES);
    await d.meta.put({ key: "seeded_v1", value: nowISO() });
    await d.meta.put({ key: "seeded_v2", value: nowISO() });
    await d.meta.put({ key: "seeded_v3", value: nowISO() });
    await d.meta.put({ key: "seeded_v4", value: nowISO() });
  });
}

/** v2: master-memory alignment for installs seeded before it existed. Adds missing records; never overwrites user edits except the rejected guarantee notes. */
async function migrate(d: StudioDB) {
  if (!(await d.meta.get("seeded_v2"))) await alignSeeds(d);
  // v3: the standard exclusions say the same in fewer words, and the guarantee names its parts. What somebody edited stays as it is.
  if (!(await d.meta.get("seeded_v3")))
    await d.transaction("rw", [d.settings, d.capabilities, d.meta], async () => {
      for (const [id, text] of Object.entries(EARLIER_CAPABILITY_TEXT)) {
        const mine = await d.capabilities.get(id);
        if (mine && mine.status !== "verified" && mine.customerFacingText === text) await d.capabilities.put(SEED_CAPABILITIES.find((c) => c.id === id)!);
      }
      const s = await d.settings.get("settings");
      if (s && EARLIER_EXCLUSIONS.some((l) => s.defaultExclusions.includes(l))) {
        const [specialty, repairs, access] = DEFAULT_EXCLUSIONS;
        const now: Record<string, string> = { [EARLIER_EXCLUSIONS[0]]: specialty, [EARLIER_EXCLUSIONS[1]]: repairs, [EARLIER_EXCLUSIONS[2]]: specialty, [EARLIER_EXCLUSIONS[3]]: access };
        await d.settings.put({ ...s, defaultExclusions: [...new Set(s.defaultExclusions.map((l) => now[l] ?? l))] });
      }
      await d.meta.put({ key: "seeded_v3", value: nowISO() });
    });
  if (!(await d.meta.get("seeded_v4"))) await startingRate(d);
}
/**
 * v4: the hourly sell rate starts at another amount. Only a device whose rep never saved one gets it, and only
 * for new proposals: each proposal keeps the rate it was made with.
 */
async function startingRate(d: StudioDB) {
  await d.transaction("rw", [d.settings, d.assumptionVersions, d.meta], async () => {
    const s = await d.settings.get("settings");
    const v = s && (await d.assumptionVersions.get(s.activeAssumptionsVersionId));
    if (v?.assumptions.sampleRate) await d.assumptionVersions.put({ ...v, assumptions: { ...v.assumptions, laborRateCentsPerHour: STARTING_RATE } });
    await d.meta.put({ key: "seeded_v4", value: nowISO() });
  });
}
async function alignSeeds(d: StudioDB) {
  await d.transaction("rw", [d.historical, d.capabilities, d.meta], async () => {
    for (const h of SEED_HISTORICAL) if (!(await d.historical.get(h.id))) await d.historical.add(h);
    const tg = await d.capabilities.get("cap_triple_guarantee");
    const seedTg = SEED_CAPABILITIES.find((c) => c.id === "cap_triple_guarantee")!;
    if (tg && /2 × 24|within 24 hours/.test(tg.internalNotes)) await d.capabilities.put({ ...tg, internalNotes: seedTg.internalNotes });
    await d.meta.put({ key: "seeded_v2", value: nowISO() });
  });
}

export async function getSettings(d: StudioDB = db()): Promise<Settings> {
  await ensureSeeded(d);
  return (await d.settings.get("settings"))!;
}

/** Change settings starting from what is saved now, so two quick changes never undo each other. */
export async function updateSettings(change: (s: Settings) => void, d: StudioDB = db()): Promise<void> {
  await d.transaction("rw", d.settings, async () => {
    const s = await d.settings.get("settings");
    if (!s) return;
    change(s);
    s.updatedAt = nowISO();
    await d.settings.put(s);
  });
}

export async function activeAssumptionVersion(d: StudioDB = db()): Promise<AssumptionVersion> {
  const s = await getSettings(d);
  return (await d.assumptionVersions.get(s.activeAssumptionsVersionId))!;
}

/** Create a new assumptions version effective from a date; prior proposals keep their own snapshot. */
export async function publishAssumptions(next: AssumptionVersion["assumptions"], note: string, effectiveDate: string, d: StudioDB = db()) {
  const v: AssumptionVersion = { id: uid("asv"), effectiveDate, createdAt: nowISO(), note, assumptions: cloneAssumptions(next) };
  await d.assumptionVersions.add(v);
  await getSettings(d);
  await updateSettings((s) => void (s.activeAssumptionsVersionId = v.id), d);
  return v;
}

/** Give the deal a new version number when scope, schedule, price or terms changed. */
export function stampQuote(p: Proposal): Proposal {
  const key = commercialKey(p);
  if (p.quote?.key === key) return p;
  return { ...p, quote: { version: (p.quote?.version ?? 0) + 1, key, at: nowISO() } };
}

export async function saveProposal(p: Proposal, d: StudioDB = db()) {
  const next = { ...stampQuote(p), updatedAt: nowISO() };
  await d.proposals.put(next);
  return next;
}

export async function snapshotVersion(p: Proposal, reason: string, label = "", d: StudioDB = db()) {
  const last = await d.versions.where("proposalId").equals(p.id).sortBy("versionNumber");
  const versionNumber = (last.at(-1)?.versionNumber ?? 0) + 1;
  const v: ProposalVersion = { id: uid("ver"), proposalId: p.id, versionNumber, label: label || `v${versionNumber}`, reason, createdAt: nowISO(), snapshot: structuredClone(p) };
  await d.versions.add(v);
  return v;
}

export async function restoreVersion(versionId: string, d: StudioDB = db(), opts: { /** Undo of a change to the quote or the wording. A map drawn since then has nothing to do with it and stays. */ keepMaps?: boolean } = {}) {
  const v = await d.versions.get(versionId);
  if (!v) throw new Error("Version not found");
  const current = await d.proposals.get(v.proposalId);
  if (current) await snapshotVersion(current, `Auto-saved before restoring ${v.label}`, "", d);
  const restored = stampQuote({
    ...withMapsOf(structuredClone(v.snapshot), opts.keepMaps ? current : undefined),
    // Going back is a new version of the deal, so one number never means two different quotes.
    ...(current ? { quote: current.quote, handoff: current.handoff } : {}),
    // A sale stays on record whatever happens to the draft afterwards.
    ...(current?.sold ? { sold: current.sold, status: current.status, approvedSnapshot: current.approvedSnapshot } : {}),
    updatedAt: nowISO(),
  });
  await d.proposals.put(restored);
  return restored;
}

/**
 * The proposal with what another copy of it got from elsewhere in the app: its maps, and field notes added to the internal
 * notes. The same object when there is nothing new, or when there is no other copy.
 */
export function withMapsOf(p: Proposal, other: Proposal | undefined): Proposal {
  if (!other) return p;
  const internalNotes = withNotesOf(p.internalNotes ?? "", other.internalNotes ?? "");
  const same = JSON.stringify(p.placementMaps) === JSON.stringify(other.placementMaps);
  if (same) return internalNotes === (p.internalNotes ?? "") ? p : { ...p, internalNotes };
  const { placementMaps: _, ...rest } = p;
  return { ...rest, internalNotes, ...(other.placementMaps ? { placementMaps: other.placementMaps } : {}) };
}

// ───── Backup & restore ─────

export const BACKUP_FORMAT = "orkin-proposal-studio-backup";
export const BACKUP_VERSION = 1;

export async function exportBackup(d: StudioDB = db()) {
  const [proposals, versions, customers, equipment, historical, capabilities, knowledge, assets, assumptionVersions, settings] = await Promise.all([
    d.proposals.toArray(),
    d.versions.toArray(),
    d.customers.toArray(),
    d.equipment.toArray(),
    d.historical.toArray(),
    d.capabilities.toArray(),
    d.knowledge.toArray(),
    d.assets.toArray(),
    d.assumptionVersions.toArray(),
    d.settings.toArray(),
  ]);
  const research = (await d.meta.where("key").startsWithAnyOf([...RESEARCH_PREFIXES]).toArray()).map((r) => ({ id: r.key, value: r.value }));
  // Saved leads, the watch list and the last scan of Field Intelligence.
  const field = (await d.meta.where("key").startsWith(SHELF_PREFIX).toArray()).map((r) => ({ id: r.key, value: r.value }));
  // The passcode and the AI keys are credentials; never include them in backup files.
  const safeSettings = settings.map((s) => ({ ...s, ai: { ...s.ai, accessToken: "", apiKey: "", ...(s.ai.openai ? { openai: { ...s.ai.openai, key: "" } } : {}) } }));
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: nowISO(), data: { proposals, versions, customers, equipment, historical, capabilities, knowledge, assets, assumptionVersions, research, field, settings: safeSettings } };
}

export interface RestoreReport {
  counts: Record<string, number>;
}

export async function importBackup(json: unknown, mode: "merge" | "replace", d: StudioDB = db()): Promise<RestoreReport> {
  if (!json || typeof json !== "object") throw new Error("Not a backup file");
  const b = json as { format?: string; version?: number; data?: Record<string, unknown[]> };
  if (b.format !== BACKUP_FORMAT) throw new Error("This file is not an Orkin Proposal Studio backup.");
  if (typeof b.version !== "number" || b.version > BACKUP_VERSION) throw new Error("Backup was created by a newer version of the app.");
  const data = b.data ?? {};
  const tables = ["proposals", "versions", "customers", "equipment", "historical", "capabilities", "knowledge", "assets", "assumptionVersions", "settings"] as const;
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const rows = data[t];
    if (rows !== undefined && !Array.isArray(rows)) throw new Error(`Invalid backup: ${t} is not a list`);
    for (const r of (rows ?? []) as { id?: unknown }[]) if (!r || typeof r !== "object" || typeof r.id !== "string") throw new Error(`Invalid backup: ${t} row without id`);
  }
  const research = (Array.isArray(data.research) ? (data.research as { id?: unknown; value?: unknown }[]) : null)?.flatMap((r) => (typeof r?.id === "string" && RESEARCH_PREFIXES.some((p) => (r.id as string).startsWith(p)) ? [{ key: r.id, value: r.value }] : []));
  const currentSettings = await d.settings.get("settings");
  // "Everything on this device stays" also means the hourly rate and the other numbers the rep saved here.
  const mine = mode === "merge" && currentSettings ? await d.assumptionVersions.get(currentSettings.activeAssumptionsVersionId) : undefined;
  const keepNumbers = !!mine && !mine.assumptions.sampleRate;
  await d.transaction("rw", [...tables.map((t) => d[t]), d.meta], async () => {
    if (research) {
      // A backup from before there was research leaves what is here.
      if (mode === "replace") await d.meta.where("key").startsWithAnyOf([...RESEARCH_PREFIXES]).delete();
      await d.meta.bulkPut(research);
      counts.research = research.length;
    }
    if (Array.isArray(data.field)) {
      const here = d.meta.where("key").startsWith(SHELF_PREFIX);
      if (mode === "replace") await here.delete();
      await d.meta.bulkPut(shelvesFrom(data.field, mode === "merge" ? await here.toArray() : []));
    }
    if (mode === "replace") await d.meta.where("key").startsWithAnyOf([...PRIVATE_PREFIXES]).delete();
    for (const t of tables) {
      const rows = (data[t] ?? []) as never[];
      if (mode === "replace") await d[t].clear();
      if (t === "settings" && currentSettings) {
        // Keep this device's passcode, keys and choice of AI.
        for (const r of rows as unknown as Settings[]) r.ai = { ...r.ai, accessToken: currentSettings.ai.accessToken, apiKey: currentSettings.ai.apiKey ?? "", use: currentSettings.ai.use, openai: currentSettings.ai.openai };
        if (keepNumbers) for (const r of rows as unknown as Settings[]) r.activeAssumptionsVersionId = mine.id;
      }
      await (d[t] as Table<unknown, string>).bulkPut(rows);
      counts[t] = rows.length;
    }
  });
  await d.meta.put({ key: "seeded_v1", value: nowISO() });
  // A backup from an earlier version brings its earlier standard wording along.
  await d.meta.delete("seeded_v3");
  await d.meta.delete("seeded_v4");
  return { counts };
}
