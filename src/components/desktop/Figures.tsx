"use client";

import clsx from "clsx";
import type { ReactNode } from "react";
import { pct } from "@/lib/profit/format";

export type Tone = "good" | "loss" | "neutral";
export const toneOf = (n: number | null | undefined): Tone => (!n ? "neutral" : n > 0 ? "good" : "loss");

/** One margin as a bar. A margin below zero or over 100 has its number only: a bar can't show it truthfully. */
export function MarginBar({ label, value, tone }: { label: string; value: number | null; tone: Tone }) {
  return (
    <div>
      <div className="psx-spread">
        <span className="text-[13px]">{label}</span>
        <b className="num">{pct(value)}</b>
      </div>
      {value != null && value >= 0 && value <= 100 && (
        <div className="psx-track" aria-hidden>
          <div className="psx-fill" data-tone={tone} style={{ width: `${value}%` }} />
        </div>
      )}
    </div>
  );
}

const COLUMNS = (total: number) => (total <= 100 ? 20 : total <= 160 ? 24 : 30);
/** The most devices that are still drawn one by one. Larger programs have their exact numbers in words. */
const MOST = 240;

/** Every device of a route as one mark: those checked today, those a request adds or takes away, and the rest. */
export function StationGrid({ was, then, total }: { was: number; then: number; total: number }) {
  if (![was, then, total].every(Number.isSafeInteger) || total < 1 || total > MOST || Math.min(was, then) < 0 || Math.max(was, then) > total) return null;
  return (
    <div className="psx-grid" aria-hidden style={{ gridTemplateColumns: `repeat(${Math.min(COLUMNS(total), total)}, minmax(0, 1fr))` }}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-is={i < Math.min(was, then) ? "same" : i < then ? "extra" : i < was ? "removed" : undefined} />
      ))}
    </div>
  );
}

export function Legend({ tone, children }: { tone: "same" | "extra" | "removed" | "idle"; children: ReactNode }) {
  return (
    <span className="psx-row !gap-1.5 text-[12px] text-ink3">
      <span className="psx-dot" data-is={tone} aria-hidden />
      {children}
    </span>
  );
}

export function Fact({ label, children, strong }: { label: ReactNode; children: ReactNode; strong?: boolean }) {
  return (
    <div className="psx-fact">
      <dt className={clsx(strong ? "text-ink" : "psx-dim")}>{label}</dt>
      <dd className="num">{children}</dd>
    </div>
  );
}
