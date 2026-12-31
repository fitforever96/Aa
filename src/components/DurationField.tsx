"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { parseMinutes } from "@/lib/engine/duration";

const parts = (minutes: number | null) => {
  if (minutes == null) return { h: "", m: "" };
  const h = Math.floor(minutes / 60);
  const m = Math.round((minutes - h * 60) * 100) / 100;
  return { h: h ? String(h) : "", m: m || !h ? String(m) : "0" };
};

/**
 * Hours and minutes. Either field also takes the time the way it is said: "1.5", "90 minutes",
 * "1 hr 30 min". What can't be read stays visible with a word about it, and changes nothing.
 */
export function DurationField({ label, minutes, onChange, hint, large, className, name = "Time" }: { label?: ReactNode; minutes: number | null; onChange: (minutes: number | null) => void; hint?: ReactNode; large?: boolean; className?: string; /** What the time is for, for a screen reader. */ name?: string }) {
  const [raw, setRaw] = useState(() => parts(minutes));
  const [wrong, setWrong] = useState(false);
  const editing = useRef(false);
  const id = useId();
  useEffect(() => {
    if (!editing.current) setRaw(parts(minutes));
  }, [minutes]);
  const read = (next: { h: string; m: string }): number | null | undefined => {
    if (!next.h.trim() && !next.m.trim()) return null;
    // "1 hr 30 min" in one field is the whole time. "30 min" beside the hours is only its minutes.
    const h = next.h.trim() ? parseMinutes(next.h, "hours") : 0;
    const m = next.m.trim() ? parseMinutes(next.m) : 0;
    if (h == null || m == null) return undefined;
    const whole = /m|:/i.test(next.h) ? h : /h|:/i.test(next.m) ? m : null;
    return whole ?? Math.round((h + m) * 100) / 100;
  };
  const change = (next: { h: string; m: string }) => {
    setRaw(next);
    const value = read(next);
    setWrong(value === undefined);
    if (value !== undefined) onChange(value);
  };
  const leave = () => {
    editing.current = false;
    const value = read(raw);
    if (value !== undefined) setRaw(parts(value));
  };
  const field = (key: "h" | "m", unit: string) => (
    <span className="relative min-w-0 flex-1">
      <input
        id={key === "h" ? id : undefined}
        className={clsx("input num pr-12", large && "!py-3.5 text-[20px] font-semibold")}
        inputMode="decimal"
        placeholder="0"
        aria-label={`${name}, ${unit === "h" ? "hours" : "minutes"}`}
        aria-invalid={wrong || undefined}
        value={raw[key]}
        onFocus={() => (editing.current = true)}
        onBlur={leave}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        onChange={(e) => change({ ...raw, [key]: e.target.value })}
      />
      <span aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[13px] text-ink3">
        {unit}
      </span>
    </span>
  );
  return (
    <div className={className}>
      {label && (
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="flex gap-2">
        {field("h", "h")}
        {field("m", "min")}
      </div>
      {wrong ? (
        <p role="alert" className="mt-1 text-[12.5px] text-red">
          Enter a time, for example 1.5 hours or 90 minutes.
        </p>
      ) : (
        hint && <p className="mt-1 text-[12px] leading-snug text-ink3">{hint}</p>
      )}
    </div>
  );
}
