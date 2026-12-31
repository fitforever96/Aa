/// <reference types="next/image-types/global" />
"use client";

import "./desk.css";
import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";
import { Building2, ChevronRight, Factory, Hospital, PanelLeft, Warehouse, type LucideIcon } from "lucide-react";
import { toggleFolded, useFolded } from "@/lib/desktop/view";
import { usd } from "@/lib/profit/format";
import { chargesOf, openOf, UNIT_LABEL } from "@/lib/quote/charges";
import type { Proposal, PropertyModel } from "@/lib/types";
import warehouse from "./assets/warehouse.webp";
import healthcare from "./assets/healthcare.webp";
import manufacturing from "./assets/manufacturing.webp";

/** Drawings for the kinds of site that have one. They decorate; they never stand for the customer's own building. */
const ART: Partial<Record<PropertyModel, string>> = { warehouse: warehouse.src, healthcare: healthcare.src, large_industrial: manufacturing.src };
const ICON: Partial<Record<PropertyModel, LucideIcon>> = { warehouse: Warehouse, healthcare: Hospital, large_industrial: Factory };
export const artOf = (p: Proposal | null | undefined) => (p ? ART[p.property.model] : undefined);
export const siteIcon = (p: Proposal): LucideIcon => ICON[p.property.model] ?? Building2;
export const nameOf = (p: Proposal) => p.customer.name || p.property.name || p.title;
/** Where it is, when the customer's name doesn't say it already. */
export const siteOf = (p: Proposal) => (p.property.name && p.property.name !== nameOf(p) ? p.property.name : [p.property.address.city, p.property.address.state].filter(Boolean).join(", "));
export const workOf = (p: Proposal) => (p.programs.length > 1 ? `${p.programs[0].name} and ${p.programs.length - 1} more` : p.programs[0]?.name);
/** The price that leads the quote: "$600 per service". */
export const mainPrice = (p: Proposal) => {
  if (openOf(p).length === p.programs.length && p.programs.length) return "No price yet";
  const all = chargesOf(p).filter((c) => c.cents > 0),
    c = all.find((x) => x.phase === "recurring") ?? all[0];
  // The services of an unequal rotation have different prices.
  const turns = c?.step ? all.filter((x) => x.step && x.programId === c.programId).map((x) => x.cents) : [];
  return c && `${turns.length ? `${usd(Math.min(...turns))} to ${usd(Math.max(...turns))}` : usd(c.cents)} ${UNIT_LABEL[c.unit]}`;
};

export function TopBar({ from, at, children }: { from: ReactNode; at: string; children?: ReactNode }) {
  const folded = useFolded();
  return (
    <header className="psx-top">
      <div className="psx-crumbs">
        <button type="button" className="psx-icon" aria-label={folded ? "Show the navigation" : "Hide the navigation"} aria-expanded={!folded} onClick={toggleFolded}>
          <PanelLeft size={16} strokeWidth={1.8} />
        </button>
        {from}
        <ChevronRight aria-hidden />
        <b>{at}</b>
      </div>
      {children && <div className="psx-tools">{children}</div>}
    </header>
  );
}

export function Head({ title, detail, children }: { title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="psx-head psx-spread">
      <div className="min-w-0">
        <h1 className="psx-h1" data-vt-target="">
          {title}
        </h1>
        {detail && <p className="psx-sub">{detail}</p>}
      </div>
      {children && <div className="psx-row shrink-0">{children}</div>}
    </div>
  );
}

export function Section({ title, tools, children, className }: { title: string; tools?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={className}>
      <div className="psx-section psx-spread">
        <h2 className="psx-title">{title}</h2>
        {tools && <div className="psx-row !gap-5">{tools}</div>}
      </div>
      {children}
    </section>
  );
}

export function Square({ icon: Icon, hot }: { icon: LucideIcon; hot?: boolean }) {
  return (
    <span className={clsx("psx-square", hot && "psx-hot")} aria-hidden>
      <Icon size={18} strokeWidth={1.8} />
    </span>
  );
}

export function TextLink({ icon: Icon, href, onClick, children }: { icon?: LucideIcon; children: ReactNode } & ({ href: string; onClick?: undefined } | { href?: undefined; onClick: () => void })) {
  const inside = (
    <>
      {Icon && <Icon strokeWidth={1.8} aria-hidden />} {children}
    </>
  );
  return href != null ? (
    <Link href={href} className="psx-link">
      {inside}
    </Link>
  ) : (
    <button type="button" className="psx-link" onClick={onClick}>
      {inside}
    </button>
  );
}

/** A drawing on a dark ground, or nothing when the kind of site has none. */
export function Drawing({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="psx-art" src={src} alt="" decoding="async" />;
}
