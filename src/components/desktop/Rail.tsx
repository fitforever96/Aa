"use client";

import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";
import { BookOpen, Calculator, ChartNoAxesCombined, ClipboardCheck, FileText, FolderOpen, Handshake, LayoutDashboard, MapPinned, Plus, ScanSearch, Settings as Cog, type LucideIcon } from "lucide-react";
import { FieldGroup } from "@/components/field/FieldGroup";
import type { ActiveProposal, FrameState } from "@/lib/desktop/view";
import { fieldOn } from "@/lib/field/on";
import { mapsOn } from "@/lib/maps/on";
import type { DesktopSurface } from "./eligibility";

const TOOLS: { at: DesktopSurface; label: string; icon: LucideIcon; to: string }[] = [
  { at: "review", label: "Proposal review", icon: FileText, to: "step=7" },
  { at: "profit", label: "Profitability", icon: ChartNoAxesCombined, to: "step=8" },
  { at: "negotiate", label: "Negotiation", icon: Handshake, to: "step=7&view=negotiate" },
  { at: "handoff", label: "Operations handoff", icon: ClipboardCheck, to: "step=7&view=handoff" },
];
export const toolHref = (id: string, at: DesktopSurface) => `/proposal?id=${id}&${TOOLS.find((t) => t.at === at)!.to}`;

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

function Item({ href, icon: Icon, label, on, onClick }: { href: string; icon: LucideIcon; label: string; on?: boolean; onClick?: (e: React.MouseEvent) => void }) {
  return (
    <Link href={href} className="psx-nav" aria-current={on ? "page" : undefined} onClick={onClick}>
      <Icon size={18} strokeWidth={1.8} aria-hidden /> {label}
    </Link>
  );
}

/** The left navigation of every Commercial page on the desktop. Residential comes in as the link it always was. */
export function Rail({ at, path = "", frame, current, residential, name, title }: { at: DesktopSurface; /** The address, for the pages that aren't a screen of their own here. */ path?: string; frame: FrameState | null; /** The proposal the rep is working on, on screens that don't show one. */ current?: ActiveProposal | null; residential: ReactNode; name: string; title: string }) {
  const p = frame?.active ?? current;
  return (
    <aside className="psx-rail">
      <Link href="/" className="psx-brand" aria-label="Orkin Proposal Studio">
        <strong>ORKIN</strong>
        <small>Proposal Studio</small>
      </Link>
      <Link href="/compose" className="btn-primary psx-new">
        <Plus size={16} aria-hidden /> New proposal
      </Link>
      <nav aria-label="Workspace">
        <h2 className="psx-label">Workspace</h2>
        <Item href="/" icon={LayoutDashboard} label="Dashboard" on={at === "dashboard"} />
        <Item href="/intel" icon={ScanSearch} label="Pest Intelligence" on={at === "research"} />
        <div className="psx-original">{residential}</div>
        <Item href="/estimates" icon={Calculator} label="Estimates" on={at === "estimates"} />
        {mapsOn() && <Item href="/maps" icon={MapPinned} label="Placement maps" on={path.startsWith("/maps")} />}
        <Item href="/library" icon={FolderOpen} label="Library" on={/^\/(?:library|import)/.test(path)} />
        <Item href="/knowledge" icon={BookOpen} label="Knowledge" on={path.startsWith("/knowledge")} />
      </nav>
      {fieldOn() && <FieldGroup here={/^\/field(?:\/|$)/.test(path)} />}
      {p && (
        <nav aria-label={`Active account: ${p.name}`}>
          <h2 className="psx-label">Active account</h2>
          <p className="psx-active" title={p.name}>
            {p.name}
          </p>
          {TOOLS.filter((t) => t.at !== "negotiate" || p.negotiable || at === "negotiate").map((t) => (
            <Item
              key={t.at}
              href={toolHref(p.id, t.at)}
              icon={t.icon}
              label={t.label}
              on={at === t.at}
              onClick={(e) => {
                // A new tab or window opens the address. Here the open proposal moves by itself, and nothing typed is lost.
                if (!frame?.go || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                frame.go(t.at);
              }}
            />
          ))}
        </nav>
      )}
      <div className="psx-foot">
        <nav aria-label="Settings">
          <Item href="/settings" icon={Cog} label="Settings" on={path.startsWith("/settings")} />
        </nav>
        {(name || title) && (
          <div className="psx-profile">
            {initials(name) && (
              <span className="psx-bubble" aria-hidden>
                {initials(name)}
              </span>
            )}
            <div className={clsx("min-w-0", !initials(name) && "pl-1.5")}>
              <b>{name}</b>
              <span>{title}</span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
