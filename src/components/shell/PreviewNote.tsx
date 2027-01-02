"use client";

import { useEffect, useState } from "react";
import { EmptyState, Page, PageHeader } from "@/components/ui";
import { withBase } from "@/lib/base";
import { useAI, useSettings } from "@/lib/client";
import { db, ensureSeeded, importBackup, updateSettings } from "@/lib/db";
import { keyFor } from "@/lib/ai/who";
import { MASTER_MEMORY_ID, useMasterMemory } from "@/lib/memory";
import type { KnowledgeDoc, Settings } from "@/lib/types";

/** What the rep's own app has on this device. scripts/preview/apart.js sets both, and there is no other way to the app's data. */
type App = { settingsOfTheApp?: () => Promise<Settings | null>; memoryOfTheApp?: () => Promise<KnowledgeDoc | null> };
const settingsOfTheApp = async () => (await (window as App).settingsOfTheApp?.()) ?? null;

/** On an iPhone the app has a storage of its own, and in the browser it would look empty. There it is opened from its icon. */
function useApp(): { link: React.ReactNode; where: string } {
  const [here, setHere] = useState(false);
  useEffect(() => void settingsOfTheApp().then((s) => setHere(!!s)), []);
  return here
    ? {
        where: "They are in your app.",
        link: (
          <a href={withBase("").replace(/\/preview$/, "/")} className="btn-secondary w-full">
            Open my app
          </a>
        ),
      }
    : { where: "They are in your app, which you open from its icon.", link: null };
}

/**
 * Every bar at the top of a page keeps a strip of 22 px free for the label, so it covers nothing at any size.
 * What stays below such a bar while the page scrolls moves down with it. The home screen has no bar of its own.
 */
const ROOM = `
header.pt-safe, .pt-safe.inset-x-0.justify-center { padding-top: calc(env(safe-area-inset-top) + 22px) }
[data-psx-desktop] .psx-top.psx-top { padding-top: 26px }
.top-\\[132px\\] { top: 154px }
.field-room.field-room { padding-top: calc(env(safe-area-inset-top) + 22px) }
.preview-strip { height: calc(env(safe-area-inset-top) + 22px) }
body:has(.psx-top) .preview-strip { display: none }`;

/** Only in a preview build: says where the rep is, and that their own proposals are somewhere else. */
export default function PreviewNote() {
  const [open, setOpen] = useState(false);
  const { link, where } = useApp();
  const settings = useSettings();
  const ai = useAI();
  const memory = useMasterMemory().state === "loaded";
  useEffect(() => void start().catch(() => undefined), []);
  return (
    <>
      <style>{ROOM}</style>
      <div className="preview-strip fixed inset-x-0 top-0 z-[29] bg-bg/85 backdrop-blur-xl lg:left-[232px]" aria-hidden />
      <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col items-center">
        <button type="button" className="pointer-events-auto relative mt-0.5 rounded-full bg-warn/15 px-3 py-0.5 text-[11px] font-bold uppercase leading-[15px] tracking-[0.14em] text-warn ring-1 ring-warn/40 after:absolute after:-inset-x-3 after:-bottom-2 after:-top-1" aria-expanded={open} onClick={() => setOpen(!open)}>
          Preview
        </button>
        {open && (
          <div className="card pointer-events-auto mx-4 mt-2.5 max-w-sm space-y-2 p-4 text-[13.5px] leading-snug text-ink2 shadow-2xl">
            <p>This is a trial of the new version, with made-up customers.</p>
            <p>Nothing here can change your own proposals. {where} What you make here stays here, so keep real work out of it.</p>
            {keyFor(settings, ai.id) && <p>{ai.name} works here with your own key, and a request costs what it costs in your app.</p>}
            {memory && <p>Your master memory is here as a copy. It stays on this device, and the one in your app isn’t touched.</p>}
            {link && <div className="pt-1">{link}</div>}
          </div>
        )}
      </div>
    </>
  );
}

/** Residential is as it was and keeps real jobs, so a preview doesn't open it. */
export function NotInPreview() {
  const { link } = useApp();
  return (
    <>
      <PageHeader title="Residential" back="/" />
      <Page>
        <EmptyState title="Residential isn’t part of this preview" body="Nothing about it has changed. It is in your app, with your jobs." action={link} />
      </Page>
    </>
  );
}

/** The first time on a device: the AI connection, the name and the master memory the rep's own app has here, and made-up proposals to try it on. */
async function start() {
  await ensureSeeded();
  const d = db();
  // Also where a preview was opened before: without it, nothing that builds on the private standard could be tried.
  const standard = (await d.knowledge.get(MASTER_MEMORY_ID)) ? null : await (window as App).memoryOfTheApp?.();
  if (standard) await d.knowledge.put(standard);
  if (await d.meta.get("preview_started")) return;
  const app = await settingsOfTheApp();
  if (app) await updateSettings((s) => void Object.assign(s, { ai: app.ai, profile: app.profile }), d);
  const examples = await fetch(withBase("/preview-examples.json"));
  // Without them nothing is marked as done, and the next start tries again.
  if (!examples.ok) return;
  await importBackup(await examples.json(), "merge", d);
  const { name = "", title = "", phone = "", email = "" } = app?.profile ?? {};
  // They carry the rep's name like everything the rep sends, and keep their dates.
  if (name.trim()) await d.proposals.toCollection().modify((p) => void (p.document.preparedBy = [{ name, title, phone, email }]));
  await d.meta.put({ key: "preview_started", value: true });
}
