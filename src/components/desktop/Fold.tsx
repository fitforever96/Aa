"use client";

import type { ReactNode } from "react";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { Collapse } from "@/components/motion";

/** A line with a figure that opens to what is behind it. `shown` stays in view while it is closed. */
export function FactFold({ label, value, tone, note, open, onToggle, shown, children }: { label: string; value: ReactNode; tone?: "ok" | "warn"; note?: ReactNode; open: boolean; onToggle: () => void; shown?: ReactNode; children: ReactNode }) {
  return (
    <div className="psx-fold">
      <button type="button" aria-expanded={open} onClick={onToggle}>
        <span className="min-w-0 flex-1 text-left">
          <span className="psx-dim block">{label}</span>
          {note && <span className={clsx("mt-0.5 block text-[12.5px] leading-snug", tone === "warn" ? "text-warn" : "text-ink3")}>{note}</span>}
        </span>
        <b className={clsx("num", tone === "warn" && "text-warn")}>{value}</b>
        <ChevronDown size={15} className={clsx("shrink-0 text-ink3 transition-transform duration-300", open && "rotate-180")} aria-hidden />
      </button>
      {shown}
      <Collapse open={open}>{children}</Collapse>
    </div>
  );
}
