"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Check, FileUp, ScanText, Sparkles } from "lucide-react";
import { ClaudeFix } from "@/components/ClaudeFix";
import { PageViewer } from "@/components/PageViewer";
import { Badge, Callout, Card, More, Page, PageHeader, SectionTitle, Spinner, Toggle } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { aiFetch, shareOrDownload, safeFileName, useAIStatus, useEngine, useSettings, useAI } from "@/lib/client";
import { asFault, type Fault } from "@/lib/ai/meta";
import { ownMaps } from "@/lib/maps/store";
import { refuseConflicts } from "@/lib/qc";
import { IMPORT_ACCEPT, pdfPagesToPng, readImportFile, type ReadResult } from "@/lib/import/files";
import { extractFromText, fromAI, type Extraction, type ExtractedItem } from "@/lib/import/extract";
import { historicalFromExtraction, proposalFromExtraction } from "@/lib/import/apply";
import { activeAssumptionVersion, db, saveProposal, snapshotVersion } from "@/lib/db";
import { chunkText } from "@/lib/retrieval";
import { uid, nowISO } from "@/lib/ids";
import { formatMoney } from "@/lib/engine/money";
import type { CoverStyle, ImportMode, Proposal } from "@/lib/types";

const MODES: { value: ImportMode; label: string; desc: string }[] = [
  { value: "redesign", label: "Give it a new design", desc: "Every price and commitment you tick stays exactly as it is." },
  { value: "improve", label: "Improve the writing", desc: "Same scope and prices, with stronger wording and structure." },
  { value: "comprehensive", label: "Make it longer and more detailed", desc: "Adds methods, documentation and milestones. The prices stay." },
  { value: "cover_only", label: "Only replace the cover", desc: "Every other page stays exactly as it is." },
  { value: "template", label: "Use it as a pattern for someone else", desc: "Structure and services only. No customer, prices or quantities." },
  { value: "historical", label: "Keep its prices for reference", desc: "Adds the charges to your past prices, marked as this customer’s." },
];
/** The first ones are what most people come for. */
const SHOWN = 3;
const COVERS: { value: CoverStyle; label: string }[] = [
  { value: "executive_charcoal", label: "Charcoal" },
  { value: "corporate_white", label: "White" },
  { value: "property_showcase", label: "Photo" },
];
const flat = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function Choice({ mode, on, onPick }: { mode: (typeof MODES)[number]; on: boolean; onPick: () => void }) {
  return (
    <button role="radio" aria-checked={on} onClick={onPick} className={clsx("card flex w-full items-start gap-3 p-4 text-left transition", on && "!border-red ring-2 ring-red/25")}>
      <span className={clsx("mt-0.5 h-5 w-5 shrink-0 rounded-full border-2", on ? "border-red bg-red shadow-[inset_0_0_0_3px_rgb(var(--surface))]" : "hairline-strong")} />
      <span>
        <span className="block text-[15px] font-semibold">{mode.label}</span>
        <span className="block text-[12.5px] text-ink3">{mode.desc}</span>
      </span>
    </button>
  );
}

function ItemRow<T>({ it, render, onToggle }: { it: ExtractedItem<T>; render: (v: T) => React.ReactNode; onToggle: () => void }) {
  return (
    <button role="checkbox" aria-checked={it.confirmed} onClick={onToggle} className="flex w-full items-start gap-3 px-4 py-2.5 text-left">
      <span className={clsx("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", it.confirmed ? "border-ok bg-ok text-black" : "hairline-strong")}>{it.confirmed && <Check size={13} />}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{render(it.value)}</span>
        <span className="mt-0.5 block truncate text-[11.5px] text-ink3">“{it.evidence}”</span>
      </span>
      {it.confidence !== "high" && <Badge tone={it.confidence === "medium" ? "info" : "warn"}>{it.confidence === "medium" ? "Compare it" : "Unsure"}</Badge>}
    </button>
  );
}

export default function ImportPage() {
  const AI = useAI().name;
  const router = useRouter();
  const toast = useToast();
  const settings = useSettings();
  const ai = useAIStatus();
  const engine = useEngine();
  const [file, setFile] = useState<File | null>(null);
  const [read, setRead] = useState<ReadResult | null>(null);
  const [x, setX] = useState<Extraction | null>(null);
  const [mode, setMode] = useState<ImportMode>("redesign");
  const [busy, setBusy] = useState<string | null>(null);
  const [addToKnowledge, setAddToKnowledge] = useState(true);
  const [cover, setCover] = useState<CoverStyle>("executive_charcoal");
  const [problem, setProblem] = useState<{ fault: Fault; pages: boolean } | null>(null);
  /** The original with its new cover, shown before it can be sent. */
  const [made, setMade] = useState<{ blob: Blob; name: string; title: string; cover: string } | null>(null);
  const [look, setLook] = useState(false);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setX(null);
    setMade(null);
    setProblem(null);
    setBusy("read");
    try {
      const r = await readImportFile(f);
      if (r.kind === "json") {
        const j = JSON.parse(r.text);
        if (j?.format !== "orkin-proposal-studio-proposal" || !j.proposal?.id) throw new Error("This file isn’t a single proposal from this app. A full backup is restored in Settings.");
        const p: Proposal = { ...ownMaps(j.proposal as Proposal), id: uid("pro"), updatedAt: nowISO() };
        await saveProposal(p);
        toast("Proposal added", "ok");
        router.push(`/proposal?id=${p.id}`);
        return;
      }
      setRead(r);
      setX(extractFromText(r.text, r.kind === "pdf" ? "pdf_text" : r.kind === "docx" ? "docx" : "plain_text"));
    } catch (e) {
      toast(e instanceof Error ? e.message : "This file couldn’t be read.", "error");
    } finally {
      setBusy(null);
    }
  };

  const runAI = async (ocr: boolean) => {
    if (!read || !file) return;
    setBusy(ocr ? "ocr" : "ai");
    setProblem(null);
    try {
      const body = ocr ? { fileName: file.name, images: await pdfPagesToPng(read.bytes, 6) } : { fileName: file.name, text: read.text.slice(0, 280000) };
      const r = await aiFetch<{ extraction: unknown; method: "ai_text" | "ai_ocr" }>("/api/ai/extract", body, settings);
      setX(fromAI(r.extraction, r.method));
      toast(`${AI} has read it. Compare what was found with the document.`, "ok");
    } catch (e) {
      setProblem({ fault: asFault(e), pages: ocr });
    } finally {
      setBusy(null);
    }
  };

  const toggle = (path: keyof Extraction, id?: string) =>
    setX((cur) => {
      if (!cur) return cur;
      const next = structuredClone(cur);
      const v = next[path] as unknown;
      if (Array.isArray(v)) {
        const it = v.find((i: ExtractedItem<unknown>) => i.id === id);
        if (it) it.confirmed = !it.confirmed;
      } else if (v && typeof v === "object" && "confirmed" in (v as object)) (v as ExtractedItem).confirmed = !(v as ExtractedItem).confirmed;
      return next;
    });
  const confirmAll = (on: boolean) =>
    setX((cur) => {
      if (!cur) return cur;
      const next = structuredClone(cur);
      for (const k of Object.keys(next) as (keyof Extraction)[]) {
        const v = next[k] as unknown;
        if (Array.isArray(v)) v.forEach((i) => i && typeof i === "object" && "confirmed" in i && (i.confirmed = on));
        else if (v && typeof v === "object" && "confirmed" in (v as object)) (v as ExtractedItem).confirmed = on;
      }
      return next;
    });

  const sparse = read?.kind === "pdf" && read.text.replace(/\s/g, "").length / Math.max(1, read.pages ?? 1) < 120;

  const execute = async () => {
    if (!x || !file || !read || !settings) return;
    setBusy("exec");
    try {
      let docId: string | null = null;
      if (addToKnowledge && read.text.trim()) {
        docId = uid("doc");
        await db().knowledge.add({ id: docId, name: file.name, mime: file.type || read.kind, size: file.size, uploadedAt: nowISO(), text: read.text.slice(0, 2_000_000), chunks: chunkText(read.text), facts: [], extractionMethod: x.method === "ai_ocr" ? "ai_ocr" : read.kind === "pdf" ? "pdf_text" : read.kind === "docx" ? "docx" : "plain_text", notes: "Imported proposal" });
      }
      if (mode === "historical") {
        const rows = historicalFromExtraction(x, file.name, x.customer?.confirmed ? x.customer.value : "");
        if (!rows.length) throw new Error("Tick at least one charge to keep for reference.");
        await db().historical.bulkAdd(rows);
        toast(`${rows.length} ${rows.length === 1 ? "price" : "prices"} added to your past prices`, "ok");
        router.push("/knowledge?tab=historical");
        return;
      }
      const [version, catalog, capabilities] = await Promise.all([activeAssumptionVersion(), db().equipment.toArray(), db().capabilities.toArray()]);
      const p = proposalFromExtraction(x, mode, { settings, version, catalog, capabilities, fileName: file.name, docId, fullText: read.text });
      if (mode === "cover_only") {
        if (read.kind !== "pdf") throw new Error("Only a PDF can get a new cover. Choose the original PDF.");
        p.document.coverStyle = cover;
        // The new cover must not name anyone the original doesn’t.
        const strange = sparse ? [] : [p.customer.name, p.property.name].filter((n) => n && !flat(read.text).includes(flat(n)));
        if (strange.length) throw new Error(`“${strange[0]}” isn’t in the original document. Untick it above, then make the cover again.`);
        refuseConflicts(p);
        const [{ replaceCover }, { withPdf, pageImage }] = await Promise.all([import("@/lib/pdf/client"), import("@/lib/pdf/reader")]);
        const blob = await replaceCover(read.bytes, p, [], "replace");
        const front = await withPdf(new Uint8Array(await blob.arrayBuffer()), async (d) => pageImage(await d.getPage(1), 1.4));
        await saveProposal(p);
        await snapshotVersion(p, "Created from cover-only import");
        setMade({ blob, name: `${safeFileName(file.name.replace(/\.pdf$/i, ""))}_new_cover.pdf`, title: p.title, cover: front });
        return;
      }
      await saveProposal(p);
      await snapshotVersion(p, `Imported (${mode}) from ${file.name}`);
      router.push(`/proposal?id=${p.id}&step=${mode === "improve" || mode === "comprehensive" ? 6 : 0}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "This didn’t work. Your document is unchanged.", "error");
    } finally {
      setBusy(null);
    }
  };


  return (
    <>
      <PageHeader title="Import a proposal" eyebrow="PDF, Word or text" back="/library" />
      <Page>
        <Card hud className="space-y-3">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed hairline-strong px-4 py-8 text-center transition hover:bg-surface2/50">
            {busy === "read" ? <Spinner size={26} /> : <FileUp size={28} className="text-red" />}
            <span className="text-[15px] font-semibold">{file ? file.name : "Choose a completed proposal"}</span>
            <span className="text-[12.5px] text-ink3">PDF, Word or text, up to 25 MB. It is read on this device.</span>
            <input type="file" accept={IMPORT_ACCEPT} className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          {sparse && (
            <Callout tone="warn" title="This looks like a scan">
              There is hardly any text in it to read. {engine.ready ? `Let ${AI} read the pages below, then compare every value.` : `Connect ${AI} in Settings to have the pages read.`}
            </Callout>
          )}
          {read && ai?.configured && (
            <div className="space-y-2">
              <p className="text-[13px] leading-snug text-ink2">{x?.method.startsWith("ai") ? `${AI} has read this document.` : `${AI} finds more than this device can, above all in tables. The text goes to ${AI} when you tap.`}</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn-secondary" disabled={!!busy || engine.blocked != null} onClick={() => void runAI(sparse)}>
                  {busy === "ai" || (busy === "ocr" && sparse) ? <Spinner size={14} /> : <Sparkles size={15} />} {x?.method.startsWith("ai") ? "Read it again" : `Have ${AI} read it`}
                </button>
                {read.kind === "pdf" && !sparse && (
                  <button className="btn-ghost" disabled={!!busy || engine.blocked != null} onClick={() => void runAI(true)}>
                    {busy === "ocr" ? <Spinner size={14} /> : <ScanText size={15} />} Read the pages as pictures
                  </button>
                )}
              </div>
            </div>
          )}
          {problem && (
            <Callout tone="red" title={problem.fault.message}>
              <p>{problem.fault.action} What this device found is still below.</p>
              <ClaudeFix kind={problem.fault.kind} onConnected={() => void runAI(problem.pages)} />
              <button className="btn-secondary btn-sm mt-2" disabled={!!busy} onClick={() => void runAI(problem.pages)}>
                Retry
              </button>
            </Callout>
          )}
        </Card>

        {x && (
          <>
            {x.warnings.map((w, i) => (
              <Callout key={i} tone="warn" className="mt-3">{w}</Callout>
            ))}
            <SectionTitle action={<div className="flex gap-2 text-[13px]"><button className="text-red" onClick={() => confirmAll(true)}>Tick all</button><button className="text-ink3" onClick={() => confirmAll(false)}>Clear</button></div>}>Review extracted information</SectionTitle>
            <Callout className="mb-3">Compare these with the document and tick what is right. Only ticked lines are used.</Callout>
            <div className="space-y-3">
              {[
                ["Customer & site", [x.customer, x.propertyName, x.address, x.contact, x.duration].filter(Boolean) as ExtractedItem[], (k: string) => toggle(k as keyof Extraction), ["customer", "propertyName", "address", "contact", "duration"]],
              ].map(([title, items, , keys]) =>
                (items as ExtractedItem[]).length ? (
                  <Card key={title as string} pad={false} className="divide-hair overflow-hidden">
                    <div className="px-4 py-2 text-[12px] font-semibold uppercase tracking-wider text-ink3">{title as string}</div>
                    {(keys as (keyof Extraction)[]).map((k) => {
                      const it = x[k] as ExtractedItem | null;
                      return it ? <ItemRow key={k} it={it} render={(v) => <><span className="text-ink3">{String(k).replace(/([A-Z])/g, " $1").toLowerCase()}: </span>{v}</>} onToggle={() => toggle(k)} /> : null;
                    })}
                  </Card>
                ) : null,
              )}
              {(
                [
                  ["Prices", "charges", (v: { label: string; kind: string; cents: number | null; basis: string }) => <><Badge tone={v.kind === "other" ? "neutral" : "info"}>{v.kind}</Badge> {formatMoney(v.cents)} <span className="text-ink3">{v.basis}</span> — {v.label}</>],
                  ["Equipment", "equipment", (v: { name: string; quantity: number | null; unitCents: number | null }) => <>{v.quantity ?? "?"} × {v.name}{v.unitCents != null ? ` @ ${formatMoney(v.unitCents)}` : ""}</>],
                  ["Frequencies", "frequencies", (v: string) => v],
                  ["Work included", "scope", (v: string) => v],
                  ["Not included", "exclusions", (v: string) => v],
                  ["Guarantee", "guarantees", (v: string) => v],
                  ["What the customer takes care of", "responsibilities", (v: string) => v],
                ] as [string, keyof Extraction, (v: never) => React.ReactNode][]
              ).map(([title, key, render]) => {
                const list = x[key] as ExtractedItem<never>[];
                if (!list.length) return null;
                return (
                  <Card key={key} pad={false} className="divide-hair overflow-hidden">
                    <div className="px-4 py-2 text-[12px] font-semibold uppercase tracking-wider text-ink3">{title} · {list.filter((i) => i.confirmed).length} of {list.length} ticked</div>
                    {list.map((it) => (
                      <ItemRow key={it.id} it={it} render={render} onToggle={() => toggle(key, it.id)} />
                    ))}
                  </Card>
                );
              })}
            </div>

            <SectionTitle>What should happen?</SectionTitle>
            <div className="space-y-2" role="radiogroup" aria-label="What should happen">
              {MODES.slice(0, SHOWN).map((m) => (
                <Choice key={m.value} mode={m} on={mode === m.value} onPick={() => setMode(m.value)} />
              ))}
              <More label="Other ways to use it" note="Only the cover, a pattern, or its prices" start={MODES.slice(SHOWN).some((m) => m.value === mode)}>
                <div className="space-y-2">
                  {MODES.slice(SHOWN).map((m) => (
                    <Choice key={m.value} mode={m} on={mode === m.value} onPick={() => setMode(m.value)} />
                  ))}
                </div>
              </More>
            </div>
            {mode === "cover_only" && (
              <Card className="mt-3">
                <span className="field-label">New cover</span>
                <div className="flex flex-wrap gap-2">
                  {COVERS.map((c) => (
                    <button key={c.value} aria-pressed={cover === c.value} className={clsx("chip", cover === c.value && "chip-on")} onClick={() => setCover(c.value)}>
                      {c.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[12px] text-ink3">It names only the customer, site and title you ticked above.</p>
              </Card>
            )}
            <Card className="mt-3">
              <Toggle checked={addToKnowledge} onChange={setAddToKnowledge} label="Keep it with your past proposals" description="On this device only. The app looks there for similar jobs." />
            </Card>
            <button className="btn-primary mt-4 w-full" disabled={!!busy} onClick={execute}>
              {busy === "exec" ? <Spinner /> : null} {MODES.find((m) => m.value === mode)!.label}
            </button>
            {made && (
              <Card hud className="msg-in mt-3 flex items-center gap-4">
                <button className="w-[92px] shrink-0 overflow-hidden rounded-lg border hairline" onClick={() => setLook(true)} aria-label="View the new cover">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={made.cover} alt="The new cover" className="block w-full" />
                </button>
                <div className="min-w-0 space-y-2">
                  <p className="text-[14px] font-semibold leading-snug">The new cover is on. The other pages are the original ones.</p>
                  <button className="btn-primary btn-sm" onClick={() => void shareOrDownload(made.blob, made.name, made.title)}>
                    Send PDF
                  </button>
                </div>
              </Card>
            )}
            {look && made && <PageViewer pages={[made.cover]} title="New cover" onClose={() => setLook(false)} />}
          </>
        )}
      </Page>
    </>
  );
}
