"use client";

import { useEffect, useState } from "react";
import { withBase } from "@/lib/base";
import { db, ensureSeeded, importBackup } from "@/lib/db";
import { APP_STORE } from "@/lib/preview";
import type { Settings } from "@/lib/types";

/** Only in a preview build: says where the rep is, and that their own proposals are somewhere else. */
export default function PreviewNote() {
  const [open, setOpen] = useState(false);
  useEffect(() => void start().catch(() => undefined), []);
  return (
    <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col items-center">
      <button type="button" className="pointer-events-auto mt-0.5 rounded-full bg-warn/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-warn ring-1 ring-warn/40 backdrop-blur-md" aria-expanded={open} onClick={() => setOpen(!open)}>
        Preview
      </button>
      {open && (
        <div className="card pointer-events-auto mx-4 mt-1.5 max-w-sm p-4 text-[13.5px] leading-snug text-ink2 shadow-2xl">
          This is a trial of the new version with made-up customers. Your own proposals are in your app, and nothing here can change them. What you make here stays here.
          <a href={withBase("").replace(/\/preview$/, "/")} className="btn-secondary mt-3 w-full">
            Open my app
          </a>
        </div>
      )}
    </div>
  );
}

/** The first time on a device: made-up proposals to try it on, and the AI connection and name the rep's own app has here. */
async function start() {
  await ensureSeeded();
  const d = db();
  if (await d.meta.get("preview_started")) return;
  const r = await fetch(withBase("/preview-examples.json"));
  if (r.ok) await importBackup(await r.json(), "merge", d);
  const mine = await own();
  const here = await d.settings.get("settings");
  if (mine && here) await d.settings.put({ ...here, ai: mine.ai, profile: mine.profile });
  await d.meta.put({ key: "preview_started", value: true });
}

/** Reads the settings of the rep's own app on this device. It is only opened when it exists, and only to read. */
async function own(): Promise<Settings | null> {
  const all = await indexedDB.databases?.();
  if (!all?.some((x) => x.name === APP_STORE)) return null;
  return new Promise((done) => {
    const ask = indexedDB.open(APP_STORE);
    ask.onerror = () => done(null);
    ask.onsuccess = () => {
      const base = ask.result;
      const end = (x: Settings | null) => (base.close(), done(x));
      if (!base.objectStoreNames.contains("settings")) return end(null);
      const get = base.transaction("settings", "readonly").objectStore("settings").get("settings");
      get.onsuccess = () => end((get.result as Settings | undefined) ?? null);
      get.onerror = () => end(null);
    };
  });
}
