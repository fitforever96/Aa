import type { FieldSource, Renewal } from "../types";

/** What every reader takes besides its question. Tests bring their own fetch and their own day. */
export interface ReadOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  now?: number;
}

/** Every answer says when it was asked, what is missing, and whether it comes from the source itself or from a dated copy. */
export interface Answer {
  checkedAt: string;
  warnings: string[];
  partial?: boolean;
  from: "live" | "copy";
  /** The day of the agency's own file. Only for a copy. */
  asOf?: string;
}

/** One dated entry of an agency: an inspection, a citation, a fine. */
export interface AgencyRecord {
  id: string;
  type: "inspection" | "survey" | "fine" | "enforcement";
  title: string;
  text: string;
  date: string;
  status: string;
  /** direct: a pest code. related: cleaning, waste, storage, moisture, entry. context: neither. */
  relevance: "direct" | "related" | "context";
  source: FieldSource;
  code?: string;
  topic?: string;
  inspectionId?: string;
  ccn?: string;
  correctedDate?: string;
  correctionDate?: string;
  disputed?: boolean;
  /** What has to be paid, with fees. `fine` is what the ticket itself asks for. */
  amount?: number;
  fine?: number;
  /** A city ticket that was dropped or is paid. Its status says so first. */
  dismissed?: true;
  paid?: true;
}

export interface Facility {
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  source: FieldSource;
  records: AgencyRecord[];
  /** Restaurants of the Detroit health department. */
  id?: string;
  establishmentId?: string;
  listedStatus?: string;
  lat?: number;
  lon?: number;
  citationDays?: Record<"pest" | "sanitation" | "prevention" | "exclusion", number>;
  /** From the search for repeated sanitation: the topic found on the most days. */
  repeated?: { topic: "cleaning" | "waste" | "storage" | "moisture"; days: number; last: string };
  /** Nursing homes and hospitals of CMS, assisted living with a state license, assisted apartments of HUD, buildings with a city ticket. */
  kind?: "nursing" | "hospital" | "assisted" | "housing" | "tickets";
  ccn?: string;
  street?: string;
  phone?: string;
  certifiedBeds?: number;
  occupancy?: number;
  hospitalBeds?: number;
  bedPeriodEnd?: string;
  bedSource?: FieldSource;
  facilityType?: string;
  ownership?: string;
  legalName?: string;
  chain?: string;
  /** Assisted living: how many people the license allows, how long it runs, and whether the state noted a violation in the last year. */
  license?: string;
  licensedCapacity?: number;
  licenseFrom?: string;
  licenseTo?: string;
  ruleViolation?: boolean;
  county?: string;
  /** Short remarks to show with the facility. */
  scopeNotes?: string[];
  /** Apartments: how many, the last federal score of 100 and its day. 60 passes. */
  units?: number;
  score?: number;
  scoreDate?: string;
  /** The company that runs the property, and how many of the listed ones in this state it runs. */
  manager?: { name: string; phone?: string; sites?: number };
  /** Buildings: floor area in the assessor's records. Never the area to be serviced. */
  parcelId?: string;
  floorArea?: number;
  buildings?: number;
}

export interface Notice {
  id: string;
  number: string;
  title: string;
  agency: string;
  city: string;
  state: string;
  address: string;
  posted: string;
  /** With the offset the agency gave. Without one the notice is never called open. */
  deadline: string;
  stage: string;
  status: "Open" | "Verify" | "Watch" | "Awarded" | "Closed" | "Canceled";
  open: boolean;
  setAside: string;
  scope: string;
  url: string;
  nextStep: string;
  /** Only from the daily file. */
  copy?: true;
  office?: string;
  zip?: string;
  /** The scope in the agency's own sentences, shortened. */
  text?: string;
  /** Sentences of the notice that decide whether a bid is worth it. */
  facts?: { kind: "visit" | "questions" | "term" | "license" | "insurance" | "eligibility" | "incumbent"; text: string }[];
  /** Every change of the notice's type or deadline, the oldest first. */
  versions?: { posted: string; type: string; deadline: string }[];
  /** How often the agency posted under this number. */
  actions?: number;
  /** Filed as pest control, named in the title, or only one part of a larger package. */
  match?: "code" | "title" | "text";
  award?: { number: string; date: string; amount?: number; awardee: string };
  /** The newest version doesn't name the place. It comes from an earlier one, the ZIP code or the text. */
  placeFrom?: "earlier" | "zip" | "text";
}

/** What the award itself adds to the contract's basic record. */
export interface Contract extends Renewal {
  /** Who buys. The city's list knows no options, set-aside or offers. */
  level: "federal" | "state" | "city";
  /** The part of the agency, when it says more than the agency. */
  branch?: string;
  /** The office that pays. Often the hospital, park or base where the work is done. */
  site?: string;
  /** With every option used. `amount` is what has been committed so far. */
  amountWithOptions?: number;
  county?: string;
  competed?: string;
  /** The number of the last bid. The next one is often found by it. */
  solicitation?: string;
  parent?: string;
  kind?: string;
  /** The day of the last change to the contract. */
  changed?: string;
  /** Filed as pest control, or found by its description. */
  match: "code" | "words";
  /** Office, options and offers were read. */
  complete: boolean;
  /** How the city lists it, for example "Open". */
  status?: string;
  /** The day of the copy it comes from. Without one it was read just now. */
  asOf?: string;
  /** The contract itself, where it is published. */
  document?: FieldSource;
  /** Another contract for the same place that starts when this one ends. */
  successor?: { number: string; incumbent: string; start: string; end: string; url: string };
  notes: string[];
}

/** "repeat": the same sanitation topic on two or more days, across the city. */
export type FoodInput = { query: string; days: number; signal?: "pest" | "sanitation" | "prevention" | "repeat" };
export type HealthInput = { kind: "nursing" | "hospital" | "assisted"; state: string; city?: string; name?: string; zip?: string; ccn?: string; pestOnly?: boolean; sanitationOnly?: boolean };
export type BidsInput = { state: string; city?: string; days: number };
export type PropertyInput = { kind: "housing" | "tickets"; state: string; city?: string; name?: string; zip?: string; days?: number };
export type RenewalsInput = { state: string; city?: string; within: 30 | 90 | 120 | 180 | 365 };

/** Only with "repeat": `found` places had the same topic on two or more days, of `of` places with a sanitation finding in the time. */
export type FoodAnswer = Answer & { facilities: Facility[]; found?: number; of?: number };
export type HealthAnswer = Answer & { facilities: Facility[]; records: AgencyRecord[]; found?: number };
/** `found`: how many there are. At most a hundred are shown. */
export type PropertyAnswer = Answer & { facilities: Facility[]; found: number };
export type BidsAnswer = Answer & { notices: Notice[]; unplaced?: Notice[]; elsewhere?: { state: string; open: number; watch: number }[] };
/** `ended`: contracts that ran out in the last 120 days and have no visible successor, the latest first. */
export type RenewalsAnswer = Answer & { contracts: Contract[]; ended: Contract[] };

/** A place in the kit's own shape. The map draws it, so only the parts the app reads are named. */
export interface NationalSite {
  id: string;
  address: string;
  name: string;
  lat: number;
  lon: number;
  parcel: number[][][];
  footprints: number[][][];
  sources: FieldSource[];
  parcelId?: string;
  areaRecords?: { footprintSqft: number | null };
  fields: Record<string, { text: string; sources: FieldSource[]; status: string }>;
  strategy: unknown[];
}
export type NationalAnswer = { site: NationalSite | null; warnings: string[] };

/** A copy as scripts/field/copies.mjs writes it. */
interface Copy {
  date: string;
  retrieved: string;
  source: FieldSource;
  covers: string;
  counts: Record<string, number>;
}
export interface CareCopy extends Copy {
  state: string;
  hospitalDate: string;
  surveysFrom: string;
  surveysTo: string;
  tables: Record<string, { columns: string[]; rows: (string | 0)[][] }>;
}
export interface NoticesCopy extends Copy {
  newest: string;
  rows: Record<string, unknown>[];
}
export interface HomesCopy extends Copy {
  state: string;
  columns: string[];
  rows: (string | number)[][];
}
export interface ContractsCopy extends Copy {
  state: string;
  rows: { number: string; scope: string; incumbent: string; start: string; end: string; document?: string }[];
  /** The City of Detroit's rows as its own list has them, for a day on which that list is slow. */
  city?: { date: string; source?: string; rows: Record<string, unknown>[] };
}
export interface CopyIndex {
  made: string;
  files: Partial<Record<"care" | "notices" | "homes" | "contracts", Copy & { file: string; state?: string }>>;
}
