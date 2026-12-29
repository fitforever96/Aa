"use client";

import { useState } from "react";
import { Callout, Sheet, Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { importBackup } from "@/lib/db";

export interface BackupFile {
  name: string;
  json: unknown;
  at: string | null;
  proposals: number;
  documents: number;
}

const list = (v: unknown) => (Array.isArray(v) ? v.length : 0);

/** Reads a chosen file far enough to say what is in it. Nothing is changed yet. */
export async function readBackup(f: File): Promise<BackupFile> {
  if (f.size > 200 * 1024 * 1024) throw new Error("This file is too large for a backup.");
  let json: { format?: string; exportedAt?: string; data?: Record<string, unknown> };
  try {
    json = JSON.parse(await f.text());
  } catch {
    throw new Error("This file isn’t a Proposal Studio backup.");
  }
  if (!json?.data || !/proposal-studio/i.test(json.format ?? "")) throw new Error("This file isn’t a Proposal Studio backup.");
  return { name: f.name, json, at: json.exportedAt ?? null, proposals: list(json.data.proposals), documents: list(json.data.knowledge) };
}

/** Two clear choices for a backup, with what each one does to what is already here. */
export function RestoreSheet({ file, onClose }: { file: BackupFile | null; onClose: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<"merge" | "replace" | null>(null);
  const [sure, setSure] = useState(false);
  const close = () => {
    setSure(false);
    onClose();
  };
  const run = async (mode: "merge" | "replace") => {
    if (!file) return;
    setBusy(mode);
    try {
      const r = await importBackup(file.json, mode);
      toast(`Done. ${r.counts.proposals ?? 0} proposals and ${r.counts.knowledge ?? 0} documents came from the backup.`, "ok");
      close();
    } catch (e) {
      toast(e instanceof Error ? e.message : "The backup couldn’t be read. Nothing was changed.", "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Sheet open={!!file} onClose={close} title="Restore a backup">
      {file && (
        <div className="space-y-3">
          <p className="text-[14px] leading-relaxed text-ink2">
            {file.at ? `Saved ${new Date(file.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}. ` : ""}
            It holds {file.proposals} {file.proposals === 1 ? "proposal" : "proposals"} and {file.documents} {file.documents === 1 ? "document" : "documents"}.
          </p>
          <button className="btn-primary w-full" disabled={!!busy} onClick={() => void run("merge")}>
            {busy === "merge" && <Spinner size={15} />} Add it to what’s here
          </button>
          <p className="text-[12.5px] leading-snug text-ink3">Everything on this device stays. A proposal that is in both becomes the one from the backup.</p>
          {sure ? (
            <Callout tone="warn" title="This removes everything that is on this device now">
              <p>Only what is in the backup will be left. This can’t be undone.</p>
              <button className="btn-secondary mt-2.5" disabled={!!busy} onClick={() => void run("replace")}>
                {busy === "replace" && <Spinner size={15} />} Replace everything
              </button>
            </Callout>
          ) : (
            <button className="btn-ghost w-full" disabled={!!busy} onClick={() => setSure(true)}>
              Replace everything here instead
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}
