"use client";

import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Check, ExternalLink, Search, X } from "lucide-react";
import { Badge, Callout, More, Spinner, TextArea } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { aiFetch, useAIStatus, useSettings, useAI } from "@/lib/client";
import { nowISO, uid } from "@/lib/ids";
import type { ResearchFinding } from "@/lib/types";
import { suggestedResearchTopics, writerContext } from "@/lib/writer/aiPayload";
import type { StepProps } from "./types";

/** Facts from public sources. Nothing found here reaches the customer before the rep accepts it. */
export function ResearchCard({ proposal: p, update }: Pick<StepProps, "proposal" | "update">) {
  const AI = useAI().name;
  const settings = useSettings();
  const ai = useAIStatus();
  const toast = useToast();
  const [topics, setTopics] = useState("");
  const [busy, setBusy] = useState(false);
  const accepted = p.research.filter((r) => r.status === "accepted").length;

  const runResearch = async () => {
    const list = (topics || suggestedResearchTopics(p).join("\n")).split("\n").map((t) => t.trim()).filter(Boolean).slice(0, 6);
    setBusy(true);
    try {
      const r = await aiFetch<{ findings: { topic: string; summary: string; relevance: string; sources: { url: string; title: string; retrievedAt: string }[]; unverifiedUrls: string[] }[]; searches: number; parsed: boolean }>("/api/ai/research", { topics: list, context: JSON.stringify(writerContext(p)).slice(0, 3800) }, settings);
      if (!r.findings.length) toast(r.parsed ? "Research returned no findings." : "Research completed but results could not be structured. Try again.", "warn");
      update((d) =>
        void d.research.push(
          ...r.findings.map<ResearchFinding>((f) => ({ id: uid("res"), topic: f.topic, summary: f.summary, relevance: f.relevance + (f.unverifiedUrls.length ? ` (${f.unverifiedUrls.length} cited URL(s) were not returned by search and were removed.)` : ""), sources: f.sources, status: "pending", createdAt: nowISO() })),
        ),
      );
      toast(`Research complete: ${r.findings.length} finding(s) from ${r.searches} search(es)`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Research failed", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <More label="Research" note={p.research.length ? `${p.research.length} found, ${accepted} accepted` : "Facts about the pest or the site, with sources"}>
      <div className="space-y-3">
          {!ai?.research ? (
            <Callout>Live research needs {AI}. <Link href="/settings#ai" className="font-semibold text-red">Connect {AI} in Settings</Link>. No research has been performed, and the app will not claim otherwise.</Callout>
          ) : (
            <>
              <TextArea rows={3} value={topics} onChange={setTopics} placeholder={suggestedResearchTopics(p).join("\n")} hint="One topic per line. Orkin Commercial is consulted first, then EPA, CDC, USDA, OSHA and university extension sources." />
              <button className="btn-secondary" disabled={busy} onClick={runResearch}>{busy ? <Spinner /> : <Search size={16} />} Research these topics</button>
            </>
          )}
          {p.research.length > 0 && (
            <div className="space-y-2.5">
              {p.research.map((r, k) => (
                <div key={r.id} className={clsx("rounded-xl border p-3", r.status === "accepted" ? "border-ok/40" : r.status === "rejected" ? "hairline opacity-50" : "hairline")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[14px] font-semibold">{r.topic}</div>
                    <Badge tone={r.status === "accepted" ? "ok" : r.status === "rejected" ? "neutral" : "warn"}>{r.status}</Badge>
                  </div>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink2">{r.summary}</p>
                  <p className="mt-1 text-[12px] text-ink3">Relevance: {r.relevance}</p>
                  <div className="mt-2 space-y-1">
                    {r.sources.length === 0 && <div className="text-[12px] text-warn">No verifiable source returned.</div>}
                    {r.sources.map((s) => (
                      <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-[12px] text-info">
                        <ExternalLink size={12} className="shrink-0" /> <span className="truncate">{s.title}</span> <span className="shrink-0 text-ink3">· {new Date(s.retrievedAt).toLocaleDateString()}</span>
                      </a>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button className="btn-secondary btn-sm" onClick={() => update((d) => void (d.research[k].status = "accepted"))}><Check size={14} /> Accept</button>
                    <button className="btn-ghost btn-sm" onClick={() => update((d) => void (d.research[k].status = "rejected"))}><X size={14} /> Reject</button>
                  </div>
                </div>
              ))}
            </div>
          )}
      </div>
    </More>
  );
}
