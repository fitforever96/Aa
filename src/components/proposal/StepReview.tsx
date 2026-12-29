"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import { AlertTriangle, CheckCircle2, CircleDashed, ClipboardList, Eye, FileDown, History, RotateCcw, Save, Scale, TrendingUp, XCircle } from "lucide-react";
import { ActionRow } from "@/components/ActionRow";
import { DocumentCard, DocumentStatus } from "@/components/DocumentCard";
import { LengthPicker } from "@/components/LengthPicker";
import { PageViewer } from "@/components/PageViewer";
import { MatchCard } from "@/components/chat/MatchCard";
import { HandoffSheet } from "@/components/ops/HandoffSheet";
import { useSheet } from "@/components/profit/useSheet";
import { Badge, Callout, Card, SectionTitle, Spinner, TextArea } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { qcSummary, type QCCheck, type QCGroup } from "@/lib/qc";
import { db, restoreVersion, snapshotVersion } from "@/lib/db";
import { approvalState, changeStatus, STATUS_LABEL } from "@/lib/actions";
import { relTime, safeFileName, shareOrDownload } from "@/lib/client";
import { movesFromFinding } from "@/lib/negotiation/moves";
import { handoffState, type HandoffState } from "@/lib/ops/store";
import { openQuestion } from "@/lib/quote/understood";
import type { ProposalStatus } from "@/lib/types";
import { useCustomerPdf } from "@/lib/useCustomerPdf";
import type { StepProps } from "./types";

const GROUP_LABEL: Record<QCGroup, string> = { financial: "Financial", operational: "Operational", legal: "Legal & technical", document: "Document", visual: "Rendered PDF inspection" };
const HANDOFF: Record<HandoffState, { text: string; tone: "neutral" | "info" | "warn" | "ok" }> = { preview: { text: "Preview", tone: "neutral" }, sold: { text: "Ready to release", tone: "info" }, amended: { text: "Changed", tone: "warn" }, released: { text: "Released", tone: "ok" } };
/** The customer or an approver relies on the document from here on. */
const RELIED_ON: ProposalStatus[] = ["awaiting_approval", "approved", "sent"];

function StatusIcon({ s }: { s: QCCheck["status"] }) {
  if (s === "pass") return <CheckCircle2 size={16} className="shrink-0 text-ok" />;
  if (s === "warn") return <AlertTriangle size={16} className="shrink-0 text-warn" />;
  if (s === "fail") return <XCircle size={16} className="shrink-0 text-red" />;
  return <CircleDashed size={16} className="shrink-0 text-ink3" />;
}

export function StepReview(props: StepProps) {
  const { proposal: p, update, commit, goStep, negotiate } = props;
  const toast = useToast();
  const doc = useCustomerPdf(p, { width: 820 });
  const sheet = useSheet(p);
  const [busy, setBusy] = useState<string | null>(null);
  const [showPassed, setShowPassed] = useState(false);
  const [preview, setPreview] = useState(false);
  const [handoff, setHandoff] = useState<"sheet" | "sale" | null>(null);
  const versions = useLiveQuery(() => db().versions.where("proposalId").equals(p.id).reverse().sortBy("versionNumber"), [p.id]);
  // Matches your instructions has its own card. This list is about completeness and quality.
  const checks = useMemo(() => doc.checks.filter((c) => !c.id.startsWith("terms_")), [doc.checks]);
  const sum = qcSummary(checks);
  const conflicts = doc.blocking.filter((c) => !c.id.startsWith("terms_"));
  const open = useMemo(() => openQuestion(p), [p]);
  const approval = approvalState(p);
  const version = p.quote?.version ?? 1;
  const length = p.document.options.length ?? "full";
  const needsText = p.document.options.layout === "classic" && !p.document.sections.length;
  const held = doc.blocking.length ? "Settle the points in “Matches your instructions” first. Until then a sale or a release can’t be recorded." : !doc.current ? "The finished PDF is still being checked." : null;

  const mayGo = (what: string) => !sum.fail || confirm(`${sum.fail} quality ${sum.fail === 1 ? "check" : "checks"} failed. ${what} anyway?`);

  const internal = async () => {
    setBusy("internal");
    try {
      const { generateInternalPdf } = await import("@/lib/pdf/client");
      const blob = await generateInternalPdf(p, await db().historical.toArray());
      await shareOrDownload(blob, `${safeFileName(`${p.customer.name || p.property.name} ${p.title}`)}_INTERNAL_estimate.pdf`, "Internal estimate");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const setStatus = async (s: ProposalStatus) => {
    // An account is active because a version was sold, so that is what gets recorded.
    if (s === "active" && !p.sold) return setHandoff("sale");
    if (RELIED_ON.includes(s)) {
      if (doc.blocking.length) return toast("Settle the points at the top of this step first.", "warn");
      if (!doc.current) return toast(doc.error ? "The PDF couldn’t be made, so it can’t be approved or sent yet." : "The finished PDF is still being checked. Try again in a moment.", "warn");
      if (s === "approved" && !mayGo("Approve")) return;
    }
    try {
      await commit(() => changeStatus(p.id, s));
      toast(s === "approved" ? `Version ${version} approved. Its prices are kept and compared from now on.` : `Status: ${STATUS_LABEL[s]}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "The status couldn’t be changed", "error");
    }
  };

  const groups = (["financial", "operational", "legal", "document", "visual"] as QCGroup[]).map((g) => ({ g, items: checks.filter((c) => c.group === g) }));
  const costs = sheet.review.state === "current" ? <Badge tone="ok">Reviewed</Badge> : sheet.review.state === "outdated" ? <Badge tone="warn">Review again</Badge> : sheet.review.state === "changes" ? <Badge tone="warn">Changes asked</Badge> : sheet.ready && sheet.profit.missing.length ? <Badge>{sheet.profit.missing.length} to answer</Badge> : null;
  const stage = HANDOFF[handoffState(p)];

  return (
    <div className="space-y-5">
      {doc.report && <MatchCard proposal={p} report={doc.report} checking={!doc.current && !doc.error} commit={commit} onAnswer={() => goStep(5)} onModel={(f) => negotiate({ moves: movesFromFinding(p, f) })} />}
      {conflicts.length > 0 && (
        <Callout tone="warn" title="Resolve before sharing">
          {conflicts.map((c) => (
            <p key={c.id}>{c.detail}</p>
          ))}
          <div className="mt-2 flex flex-wrap gap-3">
            <button className="btn-secondary btn-sm" onClick={() => goStep(5)}>Review pricing</button>
            <button className="btn-secondary btn-sm" onClick={() => goStep(6)}>Edit document</button>
          </div>
        </Callout>
      )}

      <div className="grid grid-cols-4 gap-2">
        {[
          ["Failed", sum.fail, "text-red"],
          ["Warnings", sum.warn, "text-warn"],
          ["Passed", sum.pass, "text-ok"],
          ["Not run", sum.notRun, "text-ink3"],
        ].map(([l, v, c]) => (
          <div key={l as string} className="card p-3 text-center">
            <div className={clsx("num font-display text-[26px] font-bold leading-none", c as string)}>{v as number}</div>
            <div className="mt-1 text-[11px] font-medium text-ink3">{l}</div>
          </div>
        ))}
      </div>

      <div>
        <SectionTitle action={<button className="text-[13px] font-medium text-red" onClick={() => setShowPassed(!showPassed)}>{showPassed ? "Hide passed" : "Show all"}</button>}>Quality control</SectionTitle>
        <div className="space-y-3">
          {groups.map(({ g, items }) => {
            const shown = items.filter((c) => showPassed || c.status !== "pass");
            if (!shown.length) return null;
            return (
              <Card key={g} pad={false} className="overflow-hidden">
                <div className="hud-eyebrow border-b hairline px-4 py-2.5">{GROUP_LABEL[g]}</div>
                <div className="divide-hair">
                  {shown.map((c) => (
                    <div key={c.id} className="flex gap-2.5 px-4 py-2.5">
                      <StatusIcon s={c.status} />
                      <div className="min-w-0">
                        <div className="text-[14px] font-medium">{c.label}</div>
                        <div className="text-[12.5px] leading-snug text-ink3">{c.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
          {sum.fail + sum.warn === 0 && !showPassed && <Card className="text-[13px] text-ok">All executed checks passed.</Card>}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 text-[13px]">
          <button className="min-h-[36px] font-medium text-red" onClick={() => goStep(0)}>Fix customer info</button>
          <button className="min-h-[36px] font-medium text-red" onClick={() => goStep(5)}>Fix pricing</button>
          <button className="min-h-[36px] font-medium text-red" onClick={() => goStep(6)}>Edit document</button>
        </div>
      </div>

      <div>
        <SectionTitle action={<DocumentStatus proposal={p} doc={doc} />}>Customer proposal</SectionTitle>
        <DocumentCard proposal={p} doc={doc} onLength={(l) => update((d) => void (d.document.options.length = l))} mayExport={() => mayGo("Send it")} settle="at the top of this step">
          <div className="border-b hairline p-3">
            <LengthPicker value={length} onChange={(v) => update((d) => void (d.document.options.length = v))} />
          </div>
          {needsText && (
            <div className="border-b hairline p-3">
              <Callout tone="warn">
                The landscape layout has no written sections yet.{" "}
                <button className="font-semibold text-red" onClick={() => goStep(6)}>
                  Write them on the Document step
                </button>
              </Callout>
            </div>
          )}
        </DocumentCard>
        <nav className="card divide-hair mt-3 overflow-hidden" aria-label="Review">
          <ActionRow icon={Eye} label="Customer preview" disabled={!doc.pdf} onClick={() => setPreview(true)} />
          <ActionRow icon={TrendingUp} label="Profitability" state={costs} onClick={() => goStep(8)} />
          {!open?.blocking && <ActionRow icon={Scale} label="Negotiate" onClick={() => negotiate()} />}
          <ActionRow icon={ClipboardList} label="Operations handoff" state={<Badge tone={stage.tone}>{stage.text}</Badge>} onClick={() => setHandoff("sheet")} />
          <ActionRow icon={FileDown} label="Internal estimate PDF" state={busy === "internal" ? <Spinner size={14} /> : <Badge>Internal</Badge>} disabled={!!busy} onClick={() => void internal()} />
        </nav>
      </div>

      <div>
        <SectionTitle>Approval status</SectionTitle>
        <Card className="space-y-3">
          {approval === "superseded" && (
            <Callout tone="warn" title="The approval is for an earlier version">
              <p>
                Version {p.approvedSnapshot!.version ?? "1"} was approved on {new Date(p.approvedSnapshot!.approvedAt).toLocaleDateString("en-US", { month: "long", day: "numeric" })}. The quote is now version {version}, so that approval no longer covers it.
              </p>
              <button className="btn-secondary mt-2.5 !py-2.5 text-[13.5px]" onClick={() => void setStatus("approved")}>
                Approve version {version}
              </button>
            </Callout>
          )}
          <div className="flex flex-wrap gap-2">
            {(["draft", "in_review", "awaiting_approval", "approved", "sent", "active", "archived"] as ProposalStatus[]).map((s) => (
              <button key={s} aria-pressed={p.status === s} className={clsx("chip", p.status === s && "chip-on")} onClick={() => void setStatus(s)}>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          {approval === "current" && (
            <div className="text-[12.5px] leading-snug text-ink3">
              Version {p.approvedSnapshot!.version ?? version} approved {new Date(p.approvedSnapshot!.approvedAt).toLocaleString()}. Its prices are kept for comparison. Recorded by you on this device; the app has no sign-in, so it is not a verified approval.
            </div>
          )}
          {p.sold && (
            <div className="text-[12.5px] leading-snug text-ink3">
              Version {p.sold.version} sold {new Date(p.sold.at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.{version !== p.sold.version ? ` The quote is now version ${version}, an amendment.` : ""}
            </div>
          )}
          <TextArea label="Internal notes (never in customer PDF)" rows={3} value={p.internalNotes} onChange={(v) => update((d) => void (d.internalNotes = v))} />
        </Card>
      </div>

      <div>
        <SectionTitle
          action={
            <button
              className="btn-secondary btn-sm"
              onClick={async () => {
                const label = prompt("Version label (optional)");
                if (label === null) return;
                await snapshotVersion(p, "Manual save", label);
                toast("Version saved");
              }}
            >
              <Save size={14} /> Save version
            </button>
          }
        >
          Version history
        </SectionTitle>
        <Card pad={false} className="divide-hair overflow-hidden">
          {!versions?.length && <div className="p-4 text-[13px] text-ink3">No versions yet. Versions are saved automatically on export, approval and before AI revisions.</div>}
          {versions?.map((v) => (
            <div key={v.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[14px] font-medium"><History size={14} className="text-ink3" /> {v.label} <Badge>{STATUS_LABEL[v.snapshot.status]}</Badge></div>
                <div className="truncate text-[12px] text-ink3">{v.reason} · {relTime(v.createdAt)}</div>
              </div>
              <button
                className="btn-ghost btn-sm shrink-0"
                onClick={async () => {
                  if (!confirm(`Restore ${v.label}? The current state is saved as a new version first.`)) return;
                  await commit(() => restoreVersion(v.id));
                  toast(`Restored ${v.label}`);
                }}
              >
                <RotateCcw size={14} /> Restore
              </button>
            </div>
          ))}
        </Card>
      </div>

      {preview && doc.pdf && <PageViewer pages={doc.pdf.previews} title={p.customer.name || p.title} onClose={() => setPreview(false)} />}
      {handoff && <HandoffSheet proposal={p} update={update} commit={commit} held={held} start={handoff} onClose={() => setHandoff(null)} />}
    </div>
  );
}
