"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import { Card, Spinner, TextField } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { useKeyHere } from "@/components/ClaudeFix";
import { ClaudeKeySetup, KeysLink } from "@/components/ClaudeKeySetup";
import { claudeNeedsSetup } from "@/components/ClaudeStatus";
import { saveProfile } from "@/lib/actions";
import { updateSettings } from "@/lib/db";
import { useEngine, useSettings } from "@/lib/client";
import type { Settings } from "@/lib/types";

/** What has to be there before the first proposal: who sends it, and Claude. One step at a time, and gone once both are done. */
export function GetReady({ className, first = "Let’s get you ready" }: { className?: string; first?: string }) {
  const settings = useSettings();
  const engine = useEngine();
  // Both steps are counted from where this person started.
  const [two, setTwo] = useState(false);
  const here = useKeyHere("auth");
  if (!settings || !engine.known) return null;
  const nameless = !settings.profile.name.trim();
  // A key that Claude refuses is replaced the same way as the first one was added.
  const refused = here && engine.ready && engine.link === "down" && engine.problem?.kind === "auth";
  const keyless = engine.blocked === "key" || refused;
  const box = (step: string | null, title: ReactNode, children: ReactNode) => (
    <Card hud className={clsx("border-red/40", className)}>
      {step && <div className="hud-eyebrow mb-1.5">{step}</div>}
      <h2 className="text-[17px] font-semibold leading-snug">{title}</h2>
      {children}
    </Card>
  );

  if (nameless) return box(keyless ? `${first} · Step 1 of 2` : null, "Who sends your proposals?", <Sender profile={settings.profile} more={keyless} onSaved={() => setTwo(keyless)} />);
  if (keyless)
    return box(
      two ? `${first} · Step 2 of 2` : null,
      refused ? "Claude needs a new key" : "Connect Claude",
      <>
        <p className="mt-1 text-[13.5px] leading-snug text-ink2">{refused ? "The key saved on this device was probably deleted, turned off or replaced. Your proposals are safe." : "Claude writes every proposal and every change. You do this once."}</p>
        <ol className="my-3.5 space-y-2 text-[13.5px] leading-snug">
          {[
            <span key="1">
              Open <KeysLink /> and sign in.
            </span>,
            <span key="2">Tap Create Key, then copy the key.</span>,
            <span key="3">Come back here and paste it.</span>,
          ].map((x, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="hud-mono mt-px shrink-0 text-[11px] text-red">0{i + 1}</span>
              {x}
            </li>
          ))}
        </ol>
        <ClaudeKeySetup settings={settings} short />
        <p className="mt-2.5 text-[12px] leading-snug text-ink3">The key stays on this device. What you type or attach goes to Anthropic, the company behind Claude, when you press send.</p>
      </>,
    );
  if (engine.blocked === "consent")
    return box(
      null,
      "Claude is paused on this device",
      <>
        <p className="mt-1 text-[13.5px] leading-snug text-ink2">Turn it on, and what you type or attach goes to Anthropic, the company behind Claude, when you press send.</p>
        <button className="btn-primary mt-3" onClick={() => void updateSettings((s) => void (s.ai.consent = true))}>
          Turn Claude on
        </button>
      </>,
    );
  if (engine.ready && engine.link === "down" && claudeNeedsSetup(engine))
    return box(
      null,
      engine.problem?.message ?? "Claude needs your attention",
      <>
        {engine.problem?.action && <p className="mt-1 text-[13.5px] leading-snug text-ink2">{engine.problem.action}</p>}
        <Link href="/settings#ai" className="btn-primary mt-3">
          Open Claude settings
        </Link>
      </>,
    );
  return null;
}

/** Name, title, phone and email, as they are printed on every proposal. */
function Sender({ profile, more, onSaved }: { profile: Settings["profile"]; more: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [me, setMe] = useState({ name: profile.name, title: profile.title, phone: profile.phone, email: profile.email });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof me) => (v: string) => setMe((x) => ({ ...x, [k]: v }));
  const save = async () => {
    if (!me.name.trim() || busy) return;
    setBusy(true);
    try {
      await saveProfile(me);
      onSaved();
    } catch (e) {
      toast(e instanceof Error ? e.message : "That couldn’t be saved. Try again.", "error");
      setBusy(false);
    }
  };
  return (
    <form
      className="mt-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-[13.5px] leading-snug text-ink2">This goes on every proposal, so the customer knows who to call.</p>
      <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
        <TextField label="Your name" value={me.name} onChange={set("name")} autoComplete="name" />
        <TextField label="Your title" value={me.title} onChange={set("title")} autoComplete="organization-title" placeholder="Account Manager" />
        <TextField label="Your phone" type="tel" value={me.phone} onChange={set("phone")} autoComplete="tel" />
        <TextField label="Your email" type="email" value={me.email} onChange={set("email")} autoComplete="email" />
      </div>
      <button type="submit" className="btn-primary mt-4 w-full sm:w-auto" disabled={busy || !me.name.trim()}>
        {busy ? <Spinner /> : null} {more ? "Next" : "Save"} {more && !busy && <ArrowRight size={16} />}
      </button>
    </form>
  );
}
