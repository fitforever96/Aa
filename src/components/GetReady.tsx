"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import { Card, Spinner, TextField } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { useKeyHere } from "@/components/ClaudeFix";
import { useOther } from "@/components/AIPicker";
import { ClaudeKeySetup, KeysLink, NOT_CHATGPT } from "@/components/ClaudeKeySetup";
import { claudeNeedsSetup } from "@/components/ClaudeStatus";
import { saveProfile } from "@/lib/actions";
import { updateSettings } from "@/lib/db";
import { UnlockPrivateData } from "@/components/UnlockPrivateData";
import { useMasterMemory } from "@/lib/memory";
import { useEngine, useSettings } from "@/lib/client";
import { setAccess } from "@/lib/ai/who";
import type { Settings } from "@/lib/types";

/** What has to be there before the first proposal: who sends it, the AI, and the rep's master memory. One step at a time, and gone once all are done. */
export function GetReady({ className, first = "Let’s get you ready", aiOnly }: { className?: string; first?: string; /** For a screen that uses neither the sender nor the master memory. */ aiOnly?: boolean }) {
  const settings = useSettings();
  const engine = useEngine();
  const memory = useMasterMemory();
  // The steps are counted from where this person started.
  const most = useRef(0);
  const here = useKeyHere("auth");
  const other = useOther();
  if (!settings || !engine.known || !memory.state) return null;
  const ai = engine.ai;
  const nameless = !aiOnly && !settings.profile.name.trim();
  // A key that is refused is replaced the same way as the first one was added.
  const refused = here && engine.ready && engine.link === "down" && engine.problem?.kind === "auth";
  const keyless = engine.blocked === "key" || refused;
  const waiting = !aiOnly && memory.state === "locked" && !memory.later;
  const left = Number(nameless) + Number(keyless) + Number(waiting);
  most.current = Math.max(most.current, left);
  const step = most.current > 1 ? `${first} · Step ${most.current - left + 1} of ${most.current}` : null;
  const box = (step: string | null, title: ReactNode, children: ReactNode) => (
    <Card hud className={clsx("border-red/40", className)}>
      {step && <div className="hud-eyebrow mb-1.5">{step}</div>}
      <h2 className="text-[17px] font-semibold leading-snug">{title}</h2>
      {children}
    </Card>
  );

  if (nameless) return box(step, "Who sends your proposals?", <Sender profile={settings.profile} more={left > 1} />);
  if (keyless)
    return box(
      step,
      refused ? `${ai.name} needs a new key` : `Connect ${ai.name}`,
      <>
        <p className="mt-1 text-[13.5px] leading-snug text-ink2">{refused ? "The key saved on this device was probably deleted, turned off or replaced. Your proposals are safe." : `${ai.name} ${aiOnly ? "answers your questions here and writes your proposals" : "writes every proposal and every change"}. You do this once.`}</p>
        <ol className="my-3.5 space-y-2 text-[13.5px] leading-snug">
          {[
            <span key="1">
              Open <KeysLink /> and sign in.
            </span>,
            <span key="2">Tap {ai.keysButton}, then copy the key.</span>,
            <span key="3">Come back here and paste it.</span>,
          ].map((x, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="hud-mono mt-px shrink-0 text-[11px] text-red">0{i + 1}</span>
              {x}
            </li>
          ))}
        </ol>
        <ClaudeKeySetup settings={settings} short />
        <p className="mt-2.5 text-[12px] leading-snug text-ink3">The key stays on this device. What you type or attach, and your master memory, goes to {ai.recipient}, when you press send.{ai.id === "openai" && ` ${NOT_CHATGPT}`}</p>
        <button className="btn-ghost btn-sm mt-1.5 !px-0" onClick={other.use}>
          Use {other.name} instead
        </button>
      </>,
    );
  if (waiting)
    return box(
      step,
      "Load your master memory",
      <>
        <p className="mb-3 mt-1 text-[13.5px] leading-snug text-ink2">It teaches {ai.name} how you sell: what you know about Orkin, your rules and the way you write. It is encrypted, so enter your passcode once on this device.</p>
        <UnlockPrivateData compact />
        <button className="btn-ghost btn-sm mt-1.5 !px-0" onClick={() => void memory.ask(true)}>
          I’ll do it later
        </button>
      </>,
    );
  if (engine.blocked === "consent")
    return box(
      null,
      `${ai.name} is paused on this device`,
      <>
        <p className="mt-1 text-[13.5px] leading-snug text-ink2">Turn it on, and what you type or attach, and your master memory, goes to {ai.recipient}, when you press send.</p>
        <button className="btn-primary mt-3" onClick={() => void updateSettings((s) => setAccess(s, ai.id, { consent: true }))}>
          Turn {ai.name} on
        </button>
      </>,
    );
  if (engine.ready && engine.link === "down" && claudeNeedsSetup(engine))
    return box(
      null,
      engine.problem?.message ?? `${ai.name} needs your attention`,
      <>
        {engine.problem?.action && <p className="mt-1 text-[13.5px] leading-snug text-ink2">{engine.problem.action}</p>}
        <Link href="/settings#ai" className="btn-primary mt-3">
          Open {ai.name} settings
        </Link>
      </>,
    );
  return null;
}

/** Name, title, phone and email, as they are printed on every proposal. */
function Sender({ profile, more }: { profile: Settings["profile"]; more: boolean }) {
  const toast = useToast();
  const [me, setMe] = useState({ name: profile.name, title: profile.title, phone: profile.phone, email: profile.email });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof me) => (v: string) => setMe((x) => ({ ...x, [k]: v }));
  const save = async () => {
    if (!me.name.trim() || busy) return;
    setBusy(true);
    try {
      await saveProfile(me);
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
