import { FileCheck2, Radar, Scan, type LucideIcon } from "lucide-react";
import type { FieldView } from "@/lib/field/host";

/** The three tools of Field Intelligence, in the order and with the signs of the workspace's own tabs. */
export const FIELD_TOOLS: readonly { view: FieldView; label: string; icon: LucideIcon; about: string }[] = [
  { view: "radar", label: "Opportunity Radar", icon: Radar, about: "Who is worth a visit, and why now" },
  { view: "site", label: "Site Intelligence", icon: Scan, about: "One address before you walk in" },
  { view: "field", label: "Reports & bids", icon: FileCheck2, about: "Agency findings, public bids and contracts that end" },
];
export const fieldHref = (view: FieldView, address?: string) => `/field?view=${view}${address ? `&address=${encodeURIComponent(address)}` : ""}`;
/** What the page's address asks for. Anything unknown opens the radar. */
export const viewOf = (v: string | null): FieldView => FIELD_TOOLS.find((t) => t.view === v)?.view ?? "radar";
export function placeIn(params: { get: (name: string) => string | null }): { view: FieldView; address: string } {
  const view = viewOf(params.get("view"));
  return { view, address: view === "site" ? (params.get("address") ?? "").trim().slice(0, 240) : "" };
}
