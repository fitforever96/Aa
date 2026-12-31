"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Unplug } from "lucide-react";
import { Card, More, Spinner, TextField, Toggle } from "@/components/ui";
import { useEngine, useSettings } from "@/lib/client";
import { copy } from "@/lib/field/records/copies";
import type { CopyIndex } from "@/lib/field/records/types";
import { COST } from "@/lib/field/research";
import { changeFieldOwn, companionAddress, companionStatus, fieldOwn, type Companion, type CompanionStatus } from "@/lib/field/setup";

const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5">
    <dt className="min-w-0 text-[13.5px] leading-snug text-ink2">{name}</dt>
    <dd className="num shrink-0 text-[13.5px]">{children}</dd>
  </div>
);

/** What the copies hold, in the rep's words. The files and their dates come from the list the app publishes with them. */
const COPIED: [keyof CopyIndex["files"], string][] = [
  ["notices", "Federal bids"],
  ["care", "Nursing homes and hospitals"],
  ["homes", "Assisted living"],
  ["contracts", "Contracts of the state"],
];

/** What the rep decides about Field Intelligence: when research may start, and where the records come from. */
export function FieldSettings() {
  const engine = useEngine();
  const settings = useSettings();
  const own = useLiveQuery(() => fieldOwn(), []);
  const [copies, setCopies] = useState<CopyIndex["files"] | null>(null);
  useEffect(() => void copy("index").then((i) => setCopies(i.files), () => setCopies({})), []);
  if (!own) return null;
  const AI = engine.ai.name;
  const looksUp = settings?.ai.researchEnabled !== false;
  const connected = (!engine.blocked || engine.blocked === "offline") && looksUp;
  return (
    <div className="space-y-2.5">
      <Card className="space-y-2">
        <Toggle
          checked={own.research === "auto"}
          disabled={!connected && own.research !== "auto"}
          onChange={(on) => void changeFieldOwn({ research: on ? "auto" : "ask" })}
          label="Research a site when I open its brief"
          description={`${AI} then looks on the web for contacts, size and findings each time you open a new brief. ${COST.brief} When this is off, it only starts when you tap it.`}
        />
        <p className="text-[13px] leading-snug text-ink2">
          {connected ? (
            `Research uses ${AI}, on your own account. It gets the address or the place you search, never a proposal, a price or your notes.`
          ) : (
            <>
              {looksUp ? `Research needs ${AI}, and it isn’t connected. ` : `Web lookups are switched off, so ${AI} doesn’t research here either. `}
              <a href="#ai" className="font-medium text-red">
                {looksUp ? "Connect it" : "Change it"}
              </a>
              . Public records work without it.
            </>
          )}
        </p>
        <dl className="border-t hairline pt-2">
          <Fact name="Restaurants, apartments, city tickets, federal contracts">Asked live</Fact>
          {copies && COPIED.filter(([file]) => copies[file]).map(([file, name]) => (
            <Fact key={file} name={name}>
              Copy of {day(copies[file]!.date)}
            </Fact>
          ))}
        </dl>
        <p className="text-[12.5px] leading-snug text-ink3">
          {copies && !Object.keys(copies).length ? "The copies of the agency files couldn’t be opened. Connect to the internet and look again." : "Some agencies don’t answer a browser. The app brings a copy of their files with each update and says its date wherever it shows one."}
        </p>
      </Card>
      <More label="Companion server" note={own.companion ? own.companion.url.replace(/^https?:\/\//, "") : "Optional, for bids that are never a day old"}>
        <Server own={own.companion} />
      </More>
    </div>
  );
}

const can = (s: CompanionStatus) =>
  s.sam ? "Connected. Federal bids come straight from SAM.gov." : s.field ? "Connected. It has no SAM.gov key yet, so federal bids still come from the copy." : "Connected, but it can’t search anything yet.";

function Server({ own }: { own: Companion | null }) {
  const [url, setUrl] = useState(own?.url ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const test = async (typed: boolean) => {
    setBusy(true);
    setSaid(null);
    try {
      const c = typed ? { url: companionAddress(url), code: code.trim() } : own!;
      const status = await companionStatus(c);
      // Only a server that answered is kept, so a typing mistake never turns a working search off.
      if (typed) await changeFieldOwn({ companion: c });
      setCode("");
      setSaid({ ok: true, text: can(status) });
    } catch (e) {
      setSaid({ ok: false, text: e instanceof Error ? e.message : "The test didn’t work. Try again." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-[13px] leading-snug text-ink2">A small server of your own asks SAM.gov and the agencies directly. Whoever set it up gives you its address and an access code. Both stay on this device and are never in a backup.</p>
      {own ? (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-secondary btn-sm" disabled={busy} onClick={() => void test(false)}>
            {busy && <Spinner size={14} />} Test the connection
          </button>
          <button
            className="btn-ghost btn-sm"
            disabled={busy}
            onClick={() => {
              setSaid(null);
              void changeFieldOwn({ companion: null });
            }}
          >
            <Unplug size={14} /> Remove
          </button>
        </div>
      ) : (
        <form
          // An address without https:// in front is fine. The app adds it.
          noValidate
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void test(true);
          }}
        >
          <TextField label="Address" type="url" inputMode="url" autoComplete="off" value={url} placeholder="https://" onChange={setUrl} />
          <TextField label="Access code" type="password" autoComplete="off" value={code} onChange={setCode} />
          <button className="btn-primary sm:col-span-2 sm:justify-self-start" disabled={busy || !url.trim() || !code.trim()}>
            {busy && <Spinner size={15} />} Test and connect
          </button>
        </form>
      )}
      {said && (
        <p role={said.ok ? "status" : "alert"} className={said.ok ? "text-[13px] text-ok" : "text-[13px] text-red"}>
          {said.text}
        </p>
      )}
    </div>
  );
}
