"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { More, SectionTitle, Card, TextField, Toggle } from "@/components/ui";
import { closingBlocks } from "@/lib/story/blocks";
import type { Proposal, ProposalSection, SectionType } from "@/lib/types";
import { generateSection, type WriterContext } from "@/lib/writer/generate";
import { saleExclusions } from "@/lib/writer/scope";
import type { StepProps } from "./types";

type Props = Pick<StepProps, "proposal" | "update"> & { ctx: WriterContext };

const sectionOf = (p: Proposal, t: SectionType) => p.document.sections.find((s) => s.type === t);

/** A text box that keeps what is being typed and hands over clean lines. */
function Lines({ label, hint, value, onChange, rows }: { label: string; hint?: string; value: string; onChange: (v: string) => void; rows: number }) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <textarea
        className="input resize-y leading-relaxed"
        rows={rows}
        value={text}
        onFocus={() => (typing.current = true)}
        onBlur={() => {
          typing.current = false;
          setText(value);
        }}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value);
        }}
      />
      {hint && <span className="mt-1 block text-[12px] leading-snug text-ink3">{hint}</span>}
    </label>
  );
}

const clean = (v: string) => v.split("\n").map((l) => l.replace(/^\s*[-•]\s*/, "").trim()).filter(Boolean);

/**
 * What the app itself writes in the newer layouts: the guarantee, what the customer takes care of,
 * what is not included, and the next step. Only parts that really print are here.
 */
export function StandardParts({ proposal: p, update, ctx }: Props) {
  const enabled = p.document.sections.filter((s) => s.enabled);
  const closing = closingBlocks(p, enabled);
  const terms = closing.find((b) => b.role === "terms");
  const next = closing.find((b) => b.role === "next");
  const guarantee = sectionOf(p, "triple_guarantee");
  const schedules = p.portfolioSchedules.length ? sectionOf(p, "portfolio_schedules") : undefined;
  const theirs = terms?.kind === "twoLists" ? terms.left.items : [];
  // Lines that follow the deal are always there; the rep's own list comes after them.
  const fixed = saleExclusions(p);
  const listed = terms?.kind === "twoLists" ? terms.right.items.filter((x) => !fixed.includes(x)) : [];
  const changed = (t: SectionType) => sectionOf(p, t)?.source === "manual";

  const edit = (t: SectionType, fn: (s: ProposalSection) => void) =>
    update((d) => {
      let s = sectionOf(d, t);
      if (!s) {
        s = generateSection(t, d, ctx);
        d.document.sections.push(s);
      }
      fn(s);
      s.source = "manual";
      s.enabled = true;
    });
  const list = (t: SectionType, lines: string[]) =>
    edit(t, (s) => {
      s.body = lines.map((l) => `- ${l}`).join("\n");
      s.items = [];
    });
  const standard = (...types: SectionType[]) =>
    update((d) => {
      d.document.sections = d.document.sections.map((s) => (types.includes(s.type) ? { ...generateSection(s.type, d, ctx), id: s.id, enabled: s.enabled } : s));
    });

  return (
    <div>
      <SectionTitle>Parts the app fills in</SectionTitle>
      <div className="space-y-2.5">
        <Card>
          <Toggle
            checked={!!guarantee?.enabled}
            onChange={(on) =>
              update((d) => {
                const s = sectionOf(d, "triple_guarantee");
                if (s) s.enabled = on;
                else if (on) d.document.sections.push(generateSection("triple_guarantee", d, { ...ctx, includeGuarantee: true }));
              })
            }
            label="Orkin Triple Guarantee"
            description="Response, reimbursement and satisfaction, in the wording saved under Knowledge."
          />
          {schedules && <Toggle checked={schedules.enabled} onChange={(on) => update((d) => void (sectionOf(d, "portfolio_schedules")!.enabled = on))} label="Schedule for each site" description="The table with every site and its rate." />}
        </Card>
        <More label="What the customer takes care of" note={theirs.join(" ")}>
          <Lines label="One per line" rows={5} value={theirs.join("\n")} onChange={(v) => list("customer_responsibilities", clean(v))} />
        </More>
        <More label="What is not included" note={[...fixed, ...listed].join(" ")}>
          {fixed.length > 0 && (
            <div className="mb-3 text-[13px] leading-snug text-ink2">
              <span className="field-label">From your quote</span>
              {fixed.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </div>
          )}
          <Lines label={fixed.length ? "Also, one per line" : "One per line"} rows={5} value={listed.join("\n")} onChange={(v) => list("exclusions", clean(v))} />
        </More>
        <More label="Next step" note={next?.kind === "paragraph" ? next.text : undefined}>
          <Lines
            label="How the proposal ends"
            rows={3}
            value={next?.kind === "paragraph" ? next.text : ""}
            hint="One decision, and what you do next."
            onChange={(v) => edit("conclusion", (s) => void ((s.body = v.replace(/\s*\n\s*/g, " ").trim()), (s.items = [])))}
          />
        </More>
        {(changed("customer_responsibilities") || changed("exclusions") || changed("conclusion")) && (
          <button className="btn-ghost btn-sm" onClick={() => standard("customer_responsibilities", "exclusions", "conclusion")}>
            Use the standard text for these again
          </button>
        )}
      </div>
    </div>
  );
}

/** The date and the names under "Prepared by". */
export function DateAndNames({ proposal: p, update, people }: Pick<StepProps, "proposal" | "update"> & { people: Proposal["document"]["preparedBy"] }) {
  const names = p.document.preparedBy.map((x) => x.name).filter(Boolean);
  const known = [...people, ...p.document.preparedBy.filter((x) => x.name && !people.some((y) => y.name === x.name))];
  return (
    <More label="Date and who it comes from" note={[new Date(`${p.document.date}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" }), names.join(" and ") || "No name yet"].join(", ")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Date" type="date" value={p.document.date} onChange={(v) => update((d) => void (d.document.date = v))} />
        <div>
          <span className="field-label">Prepared by</span>
          {known.length ? (
            <div className="flex flex-wrap gap-2">
              {known.map((a) => {
                const on = p.document.preparedBy.some((x) => x.name === a.name);
                return (
                  <button key={a.name} type="button" aria-pressed={on} className={on ? "chip chip-on" : "chip"} onClick={() => update((d) => void (d.document.preparedBy = on ? d.document.preparedBy.filter((x) => x.name !== a.name) : [...d.document.preparedBy, a]))}>
                    {a.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <Link href="/settings" className="text-[13.5px] font-semibold text-red">
              Add your name in Settings
            </Link>
          )}
        </div>
      </div>
    </More>
  );
}
