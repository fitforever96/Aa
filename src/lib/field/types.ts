/** What the workspace (field/, shown in a frame) and the app say to each other. The record shapes are the kit's own: see field/rules. */

export interface FieldSource {
  title: string;
  url: string;
  /** The date of the record or publication, if it says one. Never the day it was read. */
  date?: string;
}

/**
 * Public searches the workspace can ask for. `property`: federally assisted apartment communities with their inspection
 * score, and commercial buildings with a city ticket for waste or rodent harborage. Only `discover` uses the rep's AI.
 */
export type FieldSearch =
  | { action: "food"; input: { query: string; days: number; signal?: "pest" | "sanitation" | "prevention" | "repeat" } }
  | { action: "health"; input: { kind: "nursing" | "hospital" | "assisted"; state: string; city?: string; name?: string; zip?: string; ccn?: string; pestOnly?: boolean; sanitationOnly?: boolean } }
  | { action: "bids"; input: { state: string; city?: string; days: number } }
  | { action: "renewals"; input: { state: string; city?: string; within: 30 | 90 | 120 | 180 | 365 } }
  | { action: "property"; input: { kind: "housing" | "tickets"; state: string; city?: string; name?: string; zip?: string; days?: number } }
  | { action: "discover"; input: { topic: string; where?: string; query?: string } };

export type SearchResult = { checkedAt: string; warnings: string[]; partial?: boolean } & Record<string, unknown>;

/** A federal pest control contract that ends. It is a date to look into, never proof of a new bid. */
export interface Renewal {
  id: string;
  /** Contract number as the agency writes it. */
  number: string;
  agency: string;
  office?: string;
  incumbent: string;
  scope: string;
  start?: string;
  /** End of the current period. */
  end: string;
  /** End with every option, when the record says it. An option year isn't an exercised extension. */
  endWithOptions?: string;
  amount?: number;
  city?: string;
  state?: string;
  zip?: string;
  setAside?: string;
  offers?: number;
  source: FieldSource;
}

/** Copies of agency files that answer no browser. The app says their date wherever it shows them. */
export interface FieldCopies {
  health?: { state: string; date: string };
  bids?: { date: string };
}

export interface FieldSetup {
  view: "radar" | "site" | "field";
  /** Records can be searched directly. */
  field: boolean;
  /** The rep's AI is connected, so paid research can run. */
  configured: boolean;
  /** Its name for the screen: "Claude" or "OpenAI". Empty when none is connected. */
  ai: string;
  /** Research runs only when asked, or also when a brief opens. */
  research: "ask" | "auto";
  /** One line per paid search: what it does and what it usually costs on the rep's own account. */
  cost?: { scan: string; brief: string; documents: string };
  public: boolean;
  us: boolean;
  sam: boolean;
  renewals: boolean;
  handoff: boolean;
  companion: boolean;
  copies: FieldCopies;
}

/** What the workspace keeps on the device, through the app, so that it is in the backup. */
export type FieldShelf = "saved" | "watch" | "seen" | "prefs" | "scan";
