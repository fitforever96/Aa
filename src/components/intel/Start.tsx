"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Building2, Bug, Camera, Trash2 } from "lucide-react";
import { GetReady } from "@/components/GetReady";
import { SectionTitle } from "@/components/ui";
import { relTime } from "@/lib/client";
import { deleteTalk, listTalks } from "@/lib/intel/talks";

export const PHOTO_ONLY = "What is in this photo, and what should I check on site?";
export const FILE_ONLY = "What in this file matters for pest management?";
export const STARTS = [
  { icon: Bug, title: "Ask about a pest", text: "Small flies around the floor drains of a restaurant kitchen: what causes them, and what fixes it?" },
  { icon: Camera, title: "Identify from a photo", text: "Add a photo. You get what it most likely is, how sure that is, and what to check." },
  { icon: Building2, title: "Research a customer", text: "Type a company name. You get what matters for the first visit, and can start a proposal from it." },
];
export const CUSTOMER = "Research this customer before my first visit: ";

/** Pest Intelligence before the first question. */
export function Start({ onPick, onOpen, children }: { onPick: (i: number) => void; onOpen: (id: string) => void; children: React.ReactNode }) {
  const talks = useLiveQuery(listTalks, []);
  return (
    <div>
      <h2 className="hud-title font-display text-[28px] font-bold uppercase leading-none tracking-tight">What do you want to know?</h2>
      <GetReady className="mt-4" aiOnly />
      <div className="stagger mt-4 grid gap-2 sm:grid-cols-3">
        {STARTS.map((s, i) => (
          <button key={s.title} onClick={() => onPick(i)} className="card press flex gap-3 p-3.5 text-left sm:flex-col">
            <s.icon size={20} className="mt-0.5 shrink-0 text-red" />
            <span className="min-w-0">
              <span className="block text-[14px] font-semibold">{s.title}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug text-ink3">{s.text}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="mt-6">{children}</div>
      {!!talks?.length && (
        <>
          <SectionTitle>Earlier questions</SectionTitle>
          <div className="card divide-hair overflow-hidden">
            {talks.map((t) => (
              <div key={t.id} className="flex items-center">
                <button className="row-press min-w-0 flex-1 px-4 py-3 text-left hover:bg-surface2/60" onClick={() => onOpen(t.id)}>
                  <span className="block truncate text-[14px] font-medium">{t.title}</span>
                  <span className="mt-0.5 block text-[12px] text-ink3">{relTime(t.updatedAt)}</span>
                </button>
                <button className="mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink3 hover:text-ink" aria-label={`Delete “${t.title}”`} onClick={() => confirm("Delete this conversation from this device?") && void deleteTalk(t)}>
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
