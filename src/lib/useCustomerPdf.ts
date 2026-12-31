"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { downloadBlob, safeFileName, shareOrDownload } from "./client";
import { db, snapshotVersion } from "./db";
import type { Fitted } from "./pdf/fit";
import { exportConflicts, fileOf, runQC, type PdfQAResult } from "./qc";
import { documentKey, hashOf } from "./quote/key";
import { matchReport, type MatchReport } from "./quote/match";
import type { ID, Proposal } from "./types";

interface Rendered {
  key: string;
  blob: Blob;
  previews: string[];
  qa: PdfQAResult;
  fit: Fitted | null;
  /** Pictures that were printed, with their page where it is known. */
  used: { id: ID; page: number | null }[];
  /** Pages behind the proposal's own ones. */
  behind: { maps: number; agreement: number };
}

export type ExportResult = "shared" | "downloaded" | "cancelled" | "blocked";

/** A part of the app or a font didn't arrive. The proposal is fine, and the next try usually works. */
const DROPPED = /load chunk|loading chunk|dynamically imported|importing a module|failed to fetch|load failed|network|i\/o read|internal error/i;
export const pdfError = (e: unknown) => {
  const said = e instanceof Error ? e.message : "";
  return DROPPED.test(said) ? { text: "The connection dropped while the PDF was being made. Your proposal is saved.", again: true } : { text: said ? `The PDF couldn’t be made: ${said}` : "The PDF couldn’t be made.", again: false };
};

/**
 * The customer PDF of a proposal, the checks that belong to that exact file, and the one way to
 * send it out. Every screen that shows or exports the document uses this, so a conflict found here
 * can't be bypassed somewhere else. A changed proposal makes the file and its checks stale at once.
 */
export function useCustomerPdf(proposal: Proposal | null | undefined, opts: { paused?: boolean; auto?: boolean; width?: number } = {}) {
  const { paused = false, auto = true, width = 760 } = opts;
  const id = proposal?.id;
  const assets = useLiveQuery(async () => (id ? db().assets.where("proposalId").equals(id).toArray() : []), [id]);
  const cover = useLiveQuery(async () => (proposal?.document.coverImageAssetId ? ((await db().assets.get(proposal.document.coverImageAssetId)) ?? null) : null), [proposal?.document.coverImageAssetId]);
  const ready = !!proposal && !!assets && cover !== undefined;
  const key = useMemo(() => (proposal && assets ? `${documentKey(proposal)}.${hashOf(assets.map((a) => [a.id, a.kind, a.caption, a.seen?.subject, a.seen?.focus, a.dataUrl.length]))}` : ""), [proposal, assets]);

  const [pdf, setPdf] = useState<Rendered | null>(null);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const dropped = useRef(false);
  // The latest proposal and files, without restarting a render that is already right.
  const now = useRef({ proposal, assets, cover });
  now.current = { proposal, assets, cover };
  const have = pdf?.key;

  useEffect(() => {
    if (!ready || paused || !key || have === key || (!auto && !asked)) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setRendering(true);
      setError(null);
      try {
        const { generateCustomerPdf, inspectPdf, renderPreviews } = await import("./pdf/client");
        const { proposal: p, assets: files, cover: c } = now.current;
        const all = [...(files ?? []), ...(c && !files?.some((x) => x.id === c.id) ? [c] : [])];
        const blob = await generateCustomerPdf(p!, all);
        const [previews, qa] = await Promise.all([renderPreviews(blob, width), inspectPdf(blob)]);
        const maps = blob.maps ?? 0;
        if (!cancelled) setPdf({ key, blob, previews, qa, fit: blob.fit ?? null, used: blob.used ?? [], behind: { maps, agreement: previews.length - qa.pageCount - maps } });
        dropped.current = false;
      } catch (e) {
        if (cancelled) return;
        const what = pdfError(e);
        setError(what.text);
        // Once by itself after a moment, then again as soon as the phone has a connection.
        if (what.again && !dropped.current && navigator.onLine) setTimeout(() => setAsked((n) => n + 1), 1500);
        dropped.current = what.again;
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
      setRendering(false);
    };
  }, [ready, paused, key, have, auto, asked, width]);

  useEffect(() => {
    const retry = () => dropped.current && setAsked((n) => n + 1);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  const current = !!pdf && pdf.key === key;
  const checks = useMemo(() => (proposal ? runQC(proposal, current ? pdf!.qa : null) : []), [proposal, current, pdf]);
  const report = useMemo<MatchReport | null>(() => (proposal ? matchReport(proposal, fileOf(current ? pdf!.qa : null)) : null), [proposal, current, pdf]);
  const blocking = useMemo(() => exportConflicts(checks), [checks]);
  const canExport = current && !paused && !rendering && !blocking.length;

  const exportPdf = useCallback(
    async (mode: "share" | "download"): Promise<ExportResult> => {
      const p = now.current.proposal;
      if (!p || !pdf || !canExport) return "blocked";
      const { maps, agreement } = pdf.behind;
      await snapshotVersion(p, `Exported customer PDF (${pdf.qa.pageCount} ${pdf.qa.pageCount === 1 ? "page" : "pages"}${maps ? `${agreement ? "," : " and"} ${maps} with placement maps` : ""}${agreement ? " and the agreement" : ""})`);
      const name = `${safeFileName(`${p.customer.name || p.property.name} ${p.title}`)}.pdf`;
      if (mode === "download") {
        downloadBlob(pdf.blob, name);
        return "downloaded";
      }
      return shareOrDownload(pdf.blob, name, p.title);
    },
    [pdf, canExport],
  );

  return { pdf, current, rendering, error, checks, report, blocking, canExport, exportPdf, render: useCallback(() => setAsked((n) => n + 1), []) };
}
export type CustomerPdf = ReturnType<typeof useCustomerPdf>;
