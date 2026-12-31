"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import { ChartColumn, ClipboardList, Eye, FileDown, Handshake, PenLine, RotateCcw, Save, Scale, TrendingUp } from "lucide-react";
import { ActionRow } from "@/components/ActionRow";
import { DocumentCard, DocumentStatus } from "@/components/DocumentCard";
import { LengthPicker, pickLength } from "@/components/LengthPicker";
import { PageViewer } from "@/components/PageViewer";
import { MatchCard } from "@/components/chat/MatchCard";
import { HandoffSheet } from "@/components/ops/HandoffSheet";
import { useSheet } from "@/components/profit/useSheet";
import { Badge, Callout, Card, More, SectionTitle, Spinner, TextArea, TextField } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { qcSummary } from "@/lib/qc";
import { db, restoreVersion, snapshotVersion } from "@/lib/db";
import { styleDocId, styleDocOf } from "@/lib/style";
import { StyleNotesSheet } from "@/components/knowledge/StyleSheet";
import { approvalState, changeStatus, STATUS_LABEL } from "@/lib/actions";
import { relTime, safeFileName, shareOrDownload, useAI } from "@/lib/client";
import { movesFromFinding } from "@/lib/negotiation/moves";
import { handoffState, type HandoffState } from "@/lib/ops/store";
import { openQuestion } from "@/lib/quote/understood";
import type { Finding } from "@/lib/quote/match";
import type { DocLength, KnowledgeDoc, ProposalStatus } from "@/lib/types";
import { useCustomerPdf } from "@/lib/useCustomerPdf";
import { keep, useHost } from "@/components/desktop/keep";
import { DeskReview } from "@/components/desktop/Review";
import { ReviewStatus } from "@/components/desktop/ReviewStatus";
import { MapsCard } from "@/components/maps/MapsCard";
import { readinessOf } from "@/lib/desktop/readiness";
import { ChecksCard } from "./ChecksCard";
import type { StepProps } from "./types";

const HANDOFF: Record<HandoffState, { text: string; tone: "neutral" | "info" | "warn" | "ok" }> = { preview: { text: "Preview", tone: "neutral" }, sold: { text: "Ready to release", tone: "info" }, amended: { text: "Changed", tone: "warn" }, released: { text: "Released", tone: "ok" } };
/** The customer or an approver relies on the document from here on. */
const RELIED_ON: ProposalStatus[] = ["awaiting_approval", "approved", "sent"];

/** The way of most proposals. The others are there when they are needed. */
const PATH: ProposalStatus[] = ["draft", "approved", "sent", "active"];
const ASIDE: ProposalStatus[] = ["in_review", "awaiting_approval", "archived"];

export function StepReview(props: StepProps) {
  const AI = useAI().name;
  const { proposal: p, update, commit, goStep, negotiate, handoff, setHandoff, desk } = props;
  const toast = useToast();
  const own = useCustomerPdf(desk ? null : p, { width: 820 });
  const doc = desk ?? own;
  const sheet = useSheet(p);
  const [busy, setBusy] = useState<string | null>(null);
  const [allVersions, setAllVersions] = useState(false);
  const [label, setLabel] = useState("");
  const [aside, setAside] = useState(false);
  const [preview, setPreview] = useState(false);
  const [learn, setLearn] = useState(false);
  const learned = useLiveQuery(() => db().knowledge.get(styleDocId(p.id)), [p.id]);
  const versions = useLiveQuery(() => db().versions.where("proposalId").equals(p.id).reverse().sortBy("versionNumber"), [p.id]);
  // Matches your instructions has its own card. This list is about completeness and quality.
  const checks = useMemo(() => doc.checks.filter((c) => !c.id.startsWith("terms_")), [doc.checks]);
  const sum = qcSummary(checks);
  const conflicts = doc.blocking.filter((c) => !c.id.startsWith("terms_"));
  const open = useMemo(() => openQuestion(p), [p]);
  const approval = approvalState(p);
  const version = p.quote?.version ?? 1;
  const needsText = p.document.options.layout === "classic" && !p.document.sections.length;
  const ready = useMemo(() => (desk ? readinessOf({ current: doc.current, error: doc.error, report: doc.report, checks: doc.checks, blocking: doc.blocking, pages: doc.pdf?.qa.pageCount }) : null), [desk, doc.current, doc.error, doc.report, doc.checks, doc.blocking, doc.pdf]);
  const held = ready ? (ready.state === "ready" ? null : ready.state === "blocked" ? `${ready.title}. Fix it in the quality review. Until then a sale or a release can’t be recorded.` : `${ready.title}.`) : doc.blocking.length ? "Settle the points in “Matches your instructions” first. Until then a sale or a release can’t be recorded." : !doc.current ? "The finished PDF is still being checked." : null;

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
      if (doc.blocking.length) return toast(ready ? `${ready.title}. Use Fix in the quality review first.` : "Settle the points at the top of this step first.", "warn");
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

  const costs = sheet.review.state === "current" ? <Badge tone="ok">Reviewed</Badge> : sheet.review.state === "outdated" ? <Badge tone="warn">Review again</Badge> : sheet.review.state === "changes" ? <Badge tone="warn">Changes asked</Badge> : sheet.ready && sheet.profit.missing.length ? <Badge>{sheet.profit.missing.length} to answer</Badge> : null;
  const stage = HANDOFF[handoffState(p)];
  const host = useHost();
  const mapsHost = useHost();

  // The same controls in both looks; only their places differ.
  const conflicted = conflicts.length > 0 && (
    <Callout tone="warn" title="Resolve before sharing">
      {conflicts.map((c) => (
        <p key={c.id}>{c.detail}</p>
      ))}
      <div className="mt-2 flex flex-wrap gap-3">
        <button className="btn-secondary btn-sm" onClick={() => goStep(5)}>
          Review pricing
        </button>
        <button className="btn-secondary btn-sm" onClick={() => goStep(6)}>
          Edit document
        </button>
      </div>
    </Callout>
  );
  const length = <LengthPicker value={p.document.options} onChange={(v) => update((d) => pickLength(d.document.options, v))} />;
  const unwritten = needsText && (
    <Callout tone="warn">
      The landscape layout has no written sections yet.{" "}
      <button className="font-semibold text-red" onClick={() => goStep(6)}>
        Write them on the Document step
      </button>
    </Callout>
  );
  const status = (
    <Card className="space-y-3">
      {desk && <div className="psx-kicker !mb-[18px]">Status</div>}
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
        {[...PATH, ...ASIDE.filter((x) => aside || x === p.status)].map((s) => (
          <button key={s} aria-pressed={p.status === s} className={clsx("chip", p.status === s && "chip-on")} onClick={() => void setStatus(s)}>
            {STATUS_LABEL[s]}
          </button>
        ))}
        {!aside && (
          <button className="chip !border-dashed" onClick={() => setAside(true)}>
            More
          </button>
        )}
      </div>
      {approval === "current" && (
        <div className="text-[12.5px] leading-snug text-ink3">
          Version {p.approvedSnapshot!.version ?? version} approved {new Date(p.approvedSnapshot!.approvedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}. Its prices are kept for comparison. Recorded by you on this device; the app has no sign-in, so it is not a verified approval.
        </div>
      )}
      {p.sold && (
        <div className="text-[12.5px] leading-snug text-ink3">
          Version {p.sold.version} sold {new Date(p.sold.at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.{version !== p.sold.version ? ` The quote is now version ${version}, an amendment.` : ""}
        </div>
      )}
    </Card>
  );
  const [mine, kept] = keep(
    host,
    <div className={desk ? "psx-stack" : "space-y-2.5"}>
      <More label="Notes for yourself" note={p.internalNotes.trim() || "Never in the customer PDF"} start={!!p.internalNotes.trim()}>
        <TextArea label="Never in the customer PDF" rows={3} value={p.internalNotes} onChange={(v) => update((d) => void (d.internalNotes = v))} />
      </More>
      <More label="Earlier versions" note={versions?.length ? `${versions.length} saved, the last one ${relTime(versions[0].createdAt)}` : `Saved by themselves before every change by ${AI}, every export and every approval`}>
        <div className="flex items-end gap-2">
          <TextField className="min-w-0 flex-1" label="Name this version (optional)" value={label} onChange={setLabel} />
          <button
            className="btn-secondary shrink-0"
            onClick={async () => {
              await snapshotVersion(p, "Saved by you", label.trim());
              setLabel("");
              toast("Version saved.", "ok");
            }}
          >
            <Save size={15} /> Save version
          </button>
        </div>
        <p className="mt-1.5 text-[12px] leading-snug text-ink3">Versions are also saved by themselves before every change by {AI}, every export and every approval.</p>
        {!!versions?.length && (
          <ul className="divide-hair mt-3 border-t hairline">
            {(allVersions ? versions : versions.slice(0, 3)).map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-medium">
                    {v.label} <Badge>{STATUS_LABEL[v.snapshot.status]}</Badge>
                  </div>
                  <div className="truncate text-[12px] text-ink3">
                    {v.reason} · {relTime(v.createdAt)}
                  </div>
                </div>
                <button
                  className="btn-ghost btn-sm shrink-0"
                  onClick={async () => {
                    if (!confirm(`Go back to ${v.label}? What you have now is saved as a version first, so you can return to it.`)) return;
                    await commit(() => restoreVersion(v.id));
                    toast(`Restored ${v.label}.`, "ok");
                  }}
                >
                  <RotateCcw size={14} /> Restore
                </button>
              </li>
            ))}
          </ul>
        )}
        {!allVersions && (versions?.length ?? 0) > 3 && (
          <button className="btn-ghost btn-sm mt-1" onClick={() => setAllVersions(true)}>
            Show all {versions!.length}
          </button>
        )}
      </More>
    </div>,
  );
  const over = (
    <>
      {preview && doc.pdf && <PageViewer pages={doc.pdf.previews} title={p.customer.name || p.title} onClose={() => setPreview(false)} />}
      {learn && <LearnStyle p={p} saved={learned} onClose={() => setLearn(false)} />}
      {handoff && <HandoffSheet proposal={p} update={update} commit={commit} held={held} start={handoff} desk={!!desk} onClose={() => setHandoff(null)} />}
    </>
  );
  const [maps, keptMaps] = keep(mapsHost, <MapsCard key={p.id} p={p} commit={commit} step={7} desk={!!desk} />);
  const match = { proposal: p, checking: !doc.current && !doc.error, commit, onAnswer: () => goStep(5), onModel: (f: Finding) => negotiate({ moves: movesFromFinding(p, f) }) };
  const mayExport = () => mayGo("Send it");
  const onLength = (l: DocLength) => update((d) => pickLength(d.document.options, l));

  if (desk)
    return (
      <>
        {!handoff && (
          <DeskReview
            p={p}
            doc={doc}
            mayExport={mayExport}
            onHandoff={() => setHandoff("sheet")}
            document={
              <DocumentCard desk proposal={p} doc={doc} commit={commit} onLength={onLength} mayExport={mayExport}>
                <div className="p-3">{length}</div>
                {unwritten && <div className="border-t hairline p-3">{unwritten}</div>}
              </DocumentCard>
            }
            quality={<ReviewStatus p={p} ready={ready!} report={doc.report} checks={checks} commit={commit} onGo={goStep} onModel={match.onModel} onRetry={doc.render} />}
            tools={
              <>
                <button className="btn-secondary" onClick={() => goStep(8)}>
                  <ChartColumn size={16} /> Profitability {costs}
                </button>
                {!open?.blocking && (
                  <button className="btn-secondary" onClick={() => negotiate()}>
                    <Handshake size={16} /> Negotiate
                  </button>
                )}
                <button className="btn-secondary" onClick={() => setHandoff("sheet")}>
                  <ClipboardList size={16} /> Operations handoff <Badge tone={stage.tone}>{stage.text}</Badge>
                </button>
                <button className="btn-secondary" disabled={!!busy} onClick={() => void internal()}>
                  {busy === "internal" ? <Spinner size={15} /> : <FileDown size={16} />} Internal estimate PDF
                </button>
                {approval === "current" && p.story && (
                  <button className="btn-secondary" onClick={() => setLearn(true)}>
                    <PenLine size={16} /> Write similar jobs like this one {learned?.style?.on && <Badge tone="ok">In use</Badge>}
                  </button>
                )}
              </>
            }
            maps={maps}
            status={status}
            kept={mine}
          />
        )}
        {over}
        {kept}
        {keptMaps}
      </>
    );
  return (
    <>
      <div className="space-y-5">
        {doc.report && <MatchCard report={doc.report} {...match} />}
        {conflicted}

        <div>
          <SectionTitle action={<DocumentStatus proposal={p} doc={doc} />}>Customer proposal</SectionTitle>
          <DocumentCard proposal={p} doc={doc} commit={commit} onLength={onLength} mayExport={mayExport} settle="at the top of this step">
            <div className="border-b hairline p-3">{length}</div>
            {unwritten && <div className="border-b hairline p-3">{unwritten}</div>}
          </DocumentCard>
        </div>

        <ChecksCard checks={checks} onGo={goStep} />

        {maps}

        <div>
          <SectionTitle>Next steps</SectionTitle>
          <nav className="card divide-hair overflow-hidden" aria-label="Review">
            <ActionRow icon={Eye} label="Customer preview" disabled={!doc.pdf} onClick={() => setPreview(true)} />
            <ActionRow icon={TrendingUp} label="Profitability" state={costs} onClick={() => goStep(8)} />
            {!open?.blocking && <ActionRow icon={Scale} label="Negotiate" onClick={() => negotiate()} />}
            <ActionRow icon={ClipboardList} label="Operations handoff" state={<Badge tone={stage.tone}>{stage.text}</Badge>} onClick={() => setHandoff("sheet")} />
            {approval === "current" && p.story && <ActionRow icon={PenLine} label="Write similar jobs like this one" state={learned?.style?.on ? <Badge tone="ok">In use</Badge> : undefined} onClick={() => setLearn(true)} />}
            <ActionRow icon={FileDown} label="Internal estimate PDF" state={busy === "internal" ? <Spinner size={14} /> : <Badge>Internal</Badge>} disabled={!!busy} onClick={() => void internal()} />
          </nav>
        </div>

        <div>
          <SectionTitle>Status</SectionTitle>
          {status}
        </div>

        {mine}
      </div>
      {over}
      {kept}
      {keptMaps}
    </>
  );
}

function LearnStyle({ p, saved, onClose }: { p: StepProps["proposal"]; saved: KnowledgeDoc | undefined; onClose: () => void }) {
  const [from] = useState(() => styleDocOf(p));
  return <StyleNotesSheet doc={saved ?? from.doc} text={from.text} onClose={onClose} />;
}
