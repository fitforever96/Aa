"use client";

import { useState } from "react";
import { Printer, SlidersHorizontal } from "lucide-react";
import { Badge, MoneyField, Segmented, Select, Sheet, Spinner, TextArea, TextField, Toggle } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { DEFAULT_RULE, ROLE_LABEL, type ReviewRole, type ReviewRule } from "@/lib/engine/profit";
import { recordReview, updateProfitSettings, type Decision } from "@/lib/profit/sheet";
import { usd } from "@/lib/profit/format";
import { safeFileName, shareOrDownload } from "@/lib/client";
import type { Proposal } from "@/lib/types";
import type { SheetState } from "./useSheet";

const HEAD = {
  review: { tone: "warn", label: "Review suggested" },
  basis: { tone: "warn", label: "Confirm review basis" },
  unknown: { tone: "warn", label: "Needs confirmation" },
  none: { tone: "neutral", label: "No reminder" },
} as const;

/** The review reminder, the printable worksheet and reviews recorded by hand. It never blocks a sale. */
export function ReviewPanel({ proposal, sheet: s }: { proposal: Proposal; sheet: SheetState }) {
  const toast = useToast();
  const { reminder, rule, review, profit } = s;
  const [open, setOpen] = useState<"record" | "rule" | null>(null);
  const [printing, setPrinting] = useState(false);
  const complete = profit.sums.combined.profit != null;

  const print = async () => {
    setPrinting(true);
    try {
      const { worksheetPdf } = await import("@/lib/profit/print");
      const blob = await worksheetPdf(proposal, s.costs, s.items, s.rule, s.sheet);
      await shareOrDownload(blob, `${safeFileName(`INTERNAL worksheet ${proposal.customer.name || proposal.property.name || proposal.title} v${proposal.quote?.version ?? 1}`)}.pdf`, "Internal worksheet");
    } catch (e) {
      toast(e instanceof Error ? `The worksheet couldn’t be made: ${e.message}` : "The worksheet couldn’t be made.", "error");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={HEAD[reminder.state].tone}>{HEAD[reminder.state].label}</Badge>
        {!rule.confirmed && <span className="text-[12px] text-ink3">Working rule, not confirmed by Finance</span>}
      </div>
      <p className="mt-2 text-[14px] leading-snug text-ink2">{reminder.text}</p>
      {reminder.reasons.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[13px] text-ink3">
          {reminder.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {review.last && (
        <div className="mt-3 rounded-xl border hairline bg-surface2/60 px-3.5 py-3 text-[13px] leading-snug" data-testid="review-record">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={review.state === "current" ? "ok" : "warn"}>{review.state === "current" ? "Reviewed" : review.state === "changes" ? "Changes requested" : "Superseded"}</Badge>
            <span className="font-semibold text-ink">
              {review.last.name || "No name given"}, {ROLE_LABEL[review.last.role]}
            </span>
          </div>
          <p className="mt-1 text-ink3">
            Version {review.last.version} · {new Date(review.last.at).toLocaleDateString()} · recorded by hand, not a verified approval
          </p>
          {review.last.note && <p className="mt-1 text-ink2">{review.last.note}</p>}
          {review.why && <p className="mt-1 text-warn">{review.why}</p>}
        </div>
      )}
      <div className="mt-3.5 flex flex-wrap gap-2">
        <button className="btn-secondary btn-sm" disabled={printing || profit.sums.combined.revenue == null} onClick={() => void print()}>
          {printing ? <Spinner size={14} /> : <Printer size={15} />} Internal worksheet PDF
        </button>
        <button className="btn-secondary btn-sm" disabled={!complete} onClick={() => setOpen("record")}>
          Record a review
        </button>
        <button className="btn-ghost btn-sm" onClick={() => setOpen("rule")}>
          <SlidersHorizontal size={14} /> Reminder rule
        </button>
      </div>
      {!complete && <p className="mt-2 text-[12px] text-ink3">A review can be recorded once every cost is answered.</p>}
      {open === "record" && (
        <RecordReview
          role={rule.role}
          version={proposal.quote?.version ?? 1}
          onClose={() => setOpen(null)}
          onSave={async (r) => {
            await s.change((sheet) => recordReview(sheet, proposal, profit, r));
            setOpen(null);
            toast("Review recorded", "ok");
          }}
        />
      )}
      {open === "rule" && <RuleSheet rule={rule} onClose={() => setOpen(null)} />}
    </div>
  );
}

function RecordReview({ role: usual, version, onClose, onSave }: { role: ReviewRole; version: number; onClose: () => void; onSave: (r: { role: ReviewRole; name: string; decision: Decision; note: string }) => void }) {
  const [role, setRole] = useState(usual);
  const [name, setName] = useState("");
  const [decision, setDecision] = useState<Decision>("ok");
  const [note, setNote] = useState("");
  return (
    <Sheet
      open
      onClose={onClose}
      title="Record a review"
      footer={
        <button className="btn-primary w-full" disabled={!name.trim()} onClick={() => onSave({ role, name, decision, note })}>
          Save review of version {version}
        </button>
      }
    >
      <div className="space-y-4">
        <p className="text-[13.5px] leading-snug text-ink2">Write down what a manager told you. The app has no sign-in, so this is a note and not a verified approval. It is marked superseded when the quote or the costs change.</p>
        <TextField label="Who reviewed it" value={name} onChange={setName} autoComplete="off" />
        <Select label="Role" value={role} onChange={setRole} options={(Object.keys(ROLE_LABEL) as ReviewRole[]).map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
        <Segmented value={decision} onChange={setDecision} options={[{ value: "ok", label: "Looks good" }, { value: "changes", label: "Needs changes" }]} />
        <TextArea label="Note (optional)" value={note} onChange={setNote} rows={3} />
      </div>
    </Sheet>
  );
}

function RuleSheet({ rule, onClose }: { rule: ReviewRule; onClose: () => void }) {
  const set = (v: Partial<ReviewRule>) => void updateProfitSettings((s) => void (s.rule = { ...s.rule, ...v }));
  return (
    <Sheet open onClose={onClose} title="Reminder rule">
      <div className="space-y-4">
        <p className="text-[13.5px] leading-snug text-ink2">When a deal should be shown to a manager. It is only a reminder and never stops a sale. It is saved on this device and applies to every worksheet here.</p>
        <MoneyField label="Amount" cents={rule.thresholdCents} onChange={(c) => c != null && set({ thresholdCents: c, confirmed: false })} />
        <Segmented value={rule.compare} onChange={(compare) => set({ compare, confirmed: false })} options={[{ value: "above", label: `Above ${usd(rule.thresholdCents)}` }, { value: "at_or_above", label: "At or above" }]} />
        <Select label="Compare" value={rule.by} onChange={(by) => set({ by, confirmed: false })} options={[{ value: "opportunity", label: "The whole opportunity" }, { value: "site", label: "Each site on its own" }]} />
        <Select label="Count" value={rule.charges} onChange={(charges) => set({ charges, confirmed: false })} options={[{ value: "all", label: "Service, equipment and setup" }, { value: "service", label: "Service and setup, not equipment" }]} />
        <Select label="Recurring service over" value={rule.basis} onChange={(basis) => set({ basis, confirmed: false })} options={[{ value: "term", label: "The quoted term" }, { value: "annual", label: "One year" }]} />
        <Select label="Send it to" value={rule.role} onChange={(role) => set({ role })} options={(Object.keys(ROLE_LABEL) as ReviewRole[]).map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
        <Toggle checked={rule.confirmed} onChange={(confirmed) => set({ confirmed })} label="Finance confirmed this rule" description="Until then the worksheet says it is a working rule." />
        <button className="btn-ghost btn-sm" onClick={() => set(DEFAULT_RULE)}>
          Back to the starting rule
        </button>
      </div>
    </Sheet>
  );
}
