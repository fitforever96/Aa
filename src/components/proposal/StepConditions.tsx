"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card, More, NumberField, SectionTitle, Segmented, Select, TextField, Toggle } from "@/components/ui";
import { relevantQuestions, type ConditionQuestion } from "@/lib/questions";
import { DEFAULT_MODEL_PROFILES } from "@/lib/engine/assumptions";
import type { AccessLevel, ActivityLevel, PropertyInfo } from "@/lib/types";
import { Recommendations } from "./Recommendations";
import type { StepProps } from "./types";

/** Questions that are open from the start. The others are one tap away, and answered ones always show. */
const FIRST = 6;
const HARDER: { key: keyof PropertyInfo["complexity"]; label: string; description: string; short: string }[] = [
  { key: "largeCampus", label: "Large campus layout", description: "Adds walking time across the grounds.", short: "large campus" },
  { key: "complexPlacement", label: "Devices that are hard to reach", description: "Adds time to get to each device. Your confirmed service minutes stay the same.", short: "hard-to-reach devices" },
  { key: "multipleAreas", label: "Several separate treatment areas", description: "Doubles the time to get from one area to the next.", short: "separate areas" },
];

export function StepConditions(props: StepProps) {
  const { proposal: p, update } = props;
  const pr = p.property;
  const services = [...new Set(p.programs.flatMap((x) => x.services))];
  const prof = DEFAULT_MODEL_PROFILES[pr.model];
  const [all, setAll] = useState(false);
  const answered = (q: ConditionQuestion) => pr.conditions[q.id] != null && pr.conditions[q.id] !== "";
  const qs = relevantQuestions(services, pr.model);
  const shown = qs.filter((q, i) => all || i < FIRST || answered(q));
  const usual = (own: number | null, model: number) => `${Math.round((own ?? model) * 100)}%`;
  const slower = HARDER.filter((h) => pr.complexity[h.key]).map((h) => h.short);

  return (
    <div className="space-y-5">
      <div>
        <SectionTitle>What the site is like</SectionTitle>
        <Card className="space-y-4">
          <div>
            <span className="field-label">Reported pest activity</span>
            <Segmented size="sm" value={pr.activityLevel} onChange={(v: ActivityLevel) => update((d) => {
                d.property.activityLevel = v;
                d.property.activityStated = true;
              })} options={[{ value: "none", label: "None" }, { value: "low", label: "Low" }, { value: "moderate", label: "Moderate" }, { value: "high", label: "High" }, { value: "severe", label: "Severe" }]} />
          </div>
          <div>
            <span className="field-label">Getting around the site</span>
            <Segmented value={pr.accessLevel} onChange={(v: AccessLevel) => update((d) => void (d.property.accessLevel = v))} options={[{ value: "easy", label: "Easy" }, { value: "moderate", label: "Moderate" }, { value: "restricted", label: "Restricted" }]} />
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle>What you know so far</SectionTitle>
        <Card>
          <div className="grid gap-3 sm:grid-cols-2">
            {shown.map((q) => {
              const v = pr.conditions[q.id];
              // An empty answer is no answer: a cleared count must not become a confirmed zero.
              const set = (val: string | number | null) =>
                update((d) => {
                  if (val == null || val === "") delete d.property.conditions[q.id];
                  else d.property.conditions[q.id] = val;
                });
              if (q.type === "number") return <NumberField key={q.id} label={q.label} hint={q.hint} value={typeof v === "number" ? v : null} allowNull onChange={set} />;
              if (q.type === "select") return <Select key={q.id} label={q.label} value={(v as string) ?? ""} onChange={set} options={[{ value: "", label: "Not noted" }, ...q.options!.map((o) => ({ value: o, label: o }))]} />;
              return <TextField key={q.id} label={q.label} hint={q.hint} value={(v as string) ?? ""} placeholder={q.placeholder} onChange={set} />;
            })}
          </div>
          {shown.length < qs.length && (
            <button type="button" className="btn-ghost btn-sm mt-3 w-full" onClick={() => setAll(true)}>
              Show {qs.length - shown.length} more <ChevronDown size={14} />
            </button>
          )}
        </Card>
        <p className="mt-2 text-[12.5px] leading-snug text-ink3">Answer only what you know. The questions follow the services you chose, and an answer may appear in the proposal.</p>
      </div>

      <More label="What makes this site slower to service" note={slower.length ? slower.join(", ") : "Nothing special"}>
        <div className="divide-hair">
          {HARDER.map((h) => (
            <Toggle key={h.key} checked={pr.complexity[h.key]} onChange={(v) => update((d) => void (d.property.complexity[h.key] = v))} label={h.label} description={h.description} />
          ))}
        </div>
      </More>

      <More label="How much of the site is treated at each visit" note={`${usual(pr.interiorCoverage, prof.interiorCoverage)} inside, ${usual(pr.exteriorCoverage, prof.exteriorCoverage)} outside`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label="Inside" suffix="%" hint={`Usual for this kind of building: ${usual(null, prof.interiorCoverage)}`} value={pr.interiorCoverage == null ? null : Math.round(pr.interiorCoverage * 100)} allowNull max={100} onChange={(v) => update((d) => void (d.property.interiorCoverage = v == null ? null : v / 100))} />
          <NumberField label="Outside" suffix="%" hint={`Usual: ${usual(null, prof.exteriorCoverage)}`} value={pr.exteriorCoverage == null ? null : Math.round(pr.exteriorCoverage * 100)} allowNull max={100} onChange={(v) => update((d) => void (d.property.exteriorCoverage = v == null ? null : v / 100))} />
          <NumberField label="Length around the building" suffix="ft" hint="Leave blank and it is worked out from the size." value={pr.perimeterFt} allowNull onChange={(v) => update((d) => void (d.property.perimeterFt = v))} />
        </div>
      </More>

      <Recommendations {...props} />
    </div>
  );
}
