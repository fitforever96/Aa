"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { PencilLine } from "lucide-react";
import { ActionRow } from "@/components/ActionRow";
import { PictureList } from "@/components/chat/Pictures";
import { SectionsSheet } from "@/components/chat/SectionsSheet";
import { Card, SectionTitle } from "@/components/ui";
import { useEngine, useSettings } from "@/lib/client";
import { db } from "@/lib/db";
import { isPlan } from "@/lib/pictures";
import type { SectionType } from "@/lib/types";
import { generateDocument, generateSection, type WriterContext } from "@/lib/writer/generate";
import { ClassicSections } from "./ClassicSections";
import { LayoutCard } from "./LayoutCard";
import { ResearchCard } from "./ResearchCard";
import { DateAndNames, StandardParts } from "./StandardParts";
import type { StepProps } from "./types";

export function StepDocument(props: StepProps) {
  const { proposal: p, update, commit } = props;
  const settings = useSettings();
  const capabilities = useLiveQuery(() => db().capabilities.toArray(), []);
  const engine = useEngine();
  const [wording, setWording] = useState(false);
  const sections = p.document.sections;
  const classic = (p.document.options.layout ?? "story") === "classic";
  const has = (t: SectionType) => sections.some((s) => s.type === t && s.enabled);
  const [guaranteed, reported] = [has("triple_guarantee"), has("reporting_capability")];
  const ctx = useMemo<WriterContext | null>(
    () => (settings && capabilities ? { settings, capabilities, includeGuarantee: guaranteed || (!sections.length && settings.guarantee.includeByDefault), includeReporting: reported } : null),
    [settings, capabilities, guaranteed, reported, sections.length],
  );
  // The parts every proposal needs are there from the start; only the classic layout has them chosen by hand.
  useEffect(() => {
    if (ctx && !classic && !sections.length) update((d) => void (d.document.sections.length || (d.document.sections = generateDocument(d, ctx))));
  }, [ctx, classic, sections.length, update]);
  const people = settings ? [settings.profile, ...(settings.profile.coAuthors ?? [])].filter((a) => a.name.trim()).map(({ name, title, phone, email }) => ({ name, title, phone, email })) : [];

  return (
    <div className="space-y-5">
      <LayoutCard {...props} />
      {!classic && (
        <div className="card overflow-hidden">
          <ActionRow icon={PencilLine} label="Rewrite or lock a section" onClick={() => setWording(true)} />
          <SectionsSheet proposal={p} open={wording} onClose={() => setWording(false)} engine={engine} commit={commit} />
        </div>
      )}
      {classic && <ClassicSections proposal={p} update={update} replace={props.replace} ctx={ctx} />}

      <div>
        <SectionTitle>Pictures and floor plans</SectionTitle>
        <Card>
          <PictureList
            proposal={p}
            used={null}
            commit={commit}
            onAdded={(list) => {
              // The classic layout prints pictures in sections of their own.
              const types = [...new Set(list.map((x): SectionType => (isPlan(x) ? "floor_plans" : "photos")))].filter((t) => !p.document.sections.some((x) => x.type === t));
              if (ctx && types.length) update((d) => types.forEach((t) => d.document.sections.splice(Math.max(0, d.document.sections.findIndex((x) => x.type === "investment")), 0, generateSection(t, d, ctx))));
            }}
          />
        </Card>
      </div>

      {!classic && ctx && sections.length > 0 && <StandardParts proposal={p} update={update} ctx={ctx} />}
      <div className="space-y-2.5">
        <DateAndNames proposal={p} update={update} people={people} />
        <ResearchCard proposal={p} update={update} />
      </div>
    </div>
  );
}
