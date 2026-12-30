"use client";

import { useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { CheckCircle2, ExternalLink, FileText, KeyRound, LockOpen } from "lucide-react";
import { Card, Field, Sheet, Spinner } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { addDocuments, forgetDocuments, unlockDocuments, versionOf } from "@/lib/residential/documents";
import { clearAll, DEFAULT_MODEL, setAccess } from "@/lib/residential/store";
import { connect, type ResidentialState } from "./useResidential";

const KEYS_URL = "https://platform.claude.com/settings/keys";
const MODEL = /^claude-[a-z0-9.-]+$/;
const said = (e: unknown) => (e instanceof Error ? e.message : "That didn’t work. Try again.");

/** The two Word files, or the ZIP they came in. */
function PickFiles({ label, className, onDone }: { label: string; className: string; onDone?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pick = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (input.current) input.current.value = "";
    if (!files.length) return;
    setBusy(true);
    setError("");
    await addDocuments(files).then(onDone, (e) => setError(said(e)));
    setBusy(false);
  };
  return (
    <>
      <input ref={input} type="file" multiple hidden accept=".docx,.zip,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => void pick(e.target.files)} data-testid="document-files" />
      <button className={className} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Spinner size={15} /> : <FileText size={15} />} {label}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] leading-snug text-red">
          {error}
        </p>
      )}
    </>
  );
}

function Unlock() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = async () => {
    setBusy(true);
    setError("");
    await unlockDocuments(code).then(
      () => setCode(""),
      (e) => setError(said(e).replace("unlock your data", "open the documents")),
    );
    setBusy(false);
  };
  return (
    <>
      <div className="flex gap-2">
        <input
          className="input font-mono uppercase tracking-wider"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Access code"
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label="Access code for the documents"
          onKeyDown={(e) => e.key === "Enter" && code.trim() && void open()}
        />
        <button className="btn-primary shrink-0" disabled={busy || code.replace(/[^a-z0-9]/gi, "").length < 8} onClick={() => void open()}>
          {busy ? <Spinner /> : <LockOpen size={16} />} Unlock
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] text-red">
          {error}
        </p>
      )}
    </>
  );
}

export function KeyBox({ model = DEFAULT_MODEL, again, onDone }: { model?: string; again?: boolean; onDone?: () => void }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    const k = key.replace(/\s+/g, "");
    if (!/^sk-ant-/.test(k)) return setError("That doesn’t look like a Claude key. It starts with “sk-ant-”.");
    setBusy(true);
    setError("");
    await connect(k, model).then(
      () => {
        setKey("");
        onDone?.();
      },
      (e) => setError(said(e)),
    );
    setBusy(false);
  };
  return (
    <>
      <div className="flex gap-2">
        <input
          className="input font-mono"
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={again ? "New key, sk-ant-…" : "sk-ant-…"}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Claude API key for Residential"
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void go();
          }}
        />
        <button className="btn-primary shrink-0" disabled={busy || !key.trim()} onClick={() => void go()}>
          {busy ? <Spinner /> : <KeyRound size={16} />} Connect
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] leading-snug text-red">
          {error}
        </p>
      )}
    </>
  );
}

const KeysLink = ({ className = "font-medium text-red" }: { className?: string }) => (
  <a className={clsx("inline-flex items-center gap-1", className)} href={KEYS_URL} target="_blank" rel="noopener noreferrer">
    platform.claude.com <ExternalLink size={12} />
  </a>
);
export const CONSENT = "By connecting you confirm that you may send both documents and the messages of a job to Anthropic, the company behind Claude, each time you press send. Anthropic bills it to your account.";

/** What Residential needs before its first request, one step at a time: the two documents, then a key of its own. */
export function GetResidentialReady({ r, className }: { r: ResidentialState; className?: string }) {
  const most = useRef(0);
  if (!r.known) return null;
  const keyless = !r.access || r.problem?.kind === "key";
  const left = Number(!r.pair) + Number(keyless);
  if (!left) return null;
  most.current = Math.max(most.current, left);
  const step = most.current > 1 ? `Residential setup · Step ${most.current - left + 1} of ${most.current}` : "Residential setup";
  const box = (title: string, children: ReactNode) => (
    <Card hud className={clsx("border-red/40", className)}>
      <div className="hud-eyebrow mb-1.5">{step}</div>
      <h2 className="text-[17px] font-semibold leading-snug">{title}</h2>
      {children}
    </Card>
  );
  if (!r.pair)
    return r.packed
      ? box(
          "Unlock your two documents",
          <>
            <p className="mb-3 mt-1 text-[13.5px] leading-snug text-ink2">The Master and the Builder come with the app, encrypted. Enter your access code once on this device. After that they load by themselves.</p>
            <Unlock />
            <PickFiles label="Choose the Word files instead" className="btn-ghost btn-sm mt-1.5 !px-0" />
          </>,
        )
      : box(
          "Load your two documents",
          <>
            <p className="mb-3 mt-1 text-[13.5px] leading-snug text-ink2">Choose the original Master and Builder, both Word files together, or the ZIP they came in. They are verified, stay on this device and load by themselves from then on.</p>
            <PickFiles label="Choose files" className="btn-primary" />
          </>,
        );
  const refused = !!r.access;
  return box(
    refused ? "Residential needs a new Claude key" : "Connect Claude for Residential",
    <>
      <p className="mt-1 text-[13.5px] leading-snug text-ink2">{refused ? "Claude doesn’t accept the saved key any more. Your jobs are safe." : "Residential has a Claude key of its own, apart from Commercial. You do this once."}</p>
      <ol className="my-3.5 space-y-2 text-[13.5px] leading-snug">
        {[
          <span key="1">
            Open <KeysLink /> and sign in.
          </span>,
          <span key="2">Tap Create key, then copy the key.</span>,
          <span key="3">Come back here and paste it.</span>,
        ].map((x, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="hud-mono mt-px shrink-0 text-[11px] text-red">0{i + 1}</span>
            {x}
          </li>
        ))}
      </ol>
      <KeyBox model={r.access?.model} again={refused} />
      <p className="mt-2.5 text-[12px] leading-snug text-ink3">The key stays on this device. {CONSENT}</p>
    </>,
  );
}

/** Documents, key and model of Residential, and the way to take all of it off this device. */
export function ResidentialSettings({ r, open, onClose, onCleared }: { r: ResidentialState; open: boolean; onClose: () => void; onCleared: () => void }) {
  const toast = useToast();
  const [model, setModel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replace, setReplace] = useState(false);
  const shown = model ?? r.access?.model ?? DEFAULT_MODEL;
  const saveModel = async () => {
    const m = shown.trim();
    if (!r.access || m === r.access.model) return;
    if (!MODEL.test(m)) return setError("A Claude model ID looks like claude-sonnet-5-6.");
    setBusy(true);
    setError("");
    await connect(r.access.key, m).then(
      () => (setModel(null), toast("Model saved")),
      (e) => setError(said(e)),
    );
    setBusy(false);
  };
  const row = "flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-ok/10 px-3.5 py-3";
  return (
    <Sheet open={open} onClose={onClose} title="Residential settings">
      <div className="space-y-6 pb-2">
        <section>
          <h3 className="hud-section mb-2.5">Documents</h3>
          {r.pair ? (
            <>
              <div className={row}>
                <span className="flex items-center gap-2 text-[14px] font-medium text-ok">
                  <CheckCircle2 size={17} className="shrink-0" /> Master and Builder verified
                </span>
                <button className="btn-ghost btn-sm" onClick={() => confirm("Take both documents off this device? Residential can’t answer without them.") && void forgetDocuments()}>
                  Remove
                </button>
              </div>
              <p className="mt-2 text-[12.5px] leading-snug text-ink3">{versionOf(r.pair)}. They load by themselves, and every byte is checked each time.</p>
            </>
          ) : r.packed ? (
            <Unlock />
          ) : (
            <PickFiles label="Choose the two Word files or the ZIP" className="btn-secondary" />
          )}
        </section>
        <section>
          <h3 className="hud-section mb-2.5">Claude</h3>
          {r.access && !replace ? (
            <>
              <div className={clsx(row, r.link === "down" && "!bg-warn/10")}>
                <span className={clsx("flex min-w-0 items-center gap-2 text-[14px] font-medium", r.link === "down" ? "text-warn" : "text-ok")}>
                  <CheckCircle2 size={17} className="shrink-0" /> {r.link === "up" ? "Connected" : r.link === "checking" ? "Checking" : "Not connected"}
                </span>
                <span className="flex gap-1.5">
                  <button className="btn-secondary btn-sm" onClick={r.recheck}>
                    Check
                  </button>
                  <button className="btn-ghost btn-sm" onClick={() => setReplace(true)}>
                    Change key
                  </button>
                </span>
              </div>
              {r.problem && <p className="mt-2 text-[12.5px] leading-snug text-warn">{r.problem.message}</p>}
              <Field label="Model" className="mt-4" hint="The one the package was written for is claude-sonnet-5-6.">
                <div className="flex gap-2">
                  <input className="input font-mono !text-[14px]" value={shown} onChange={(e) => setModel(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Claude model ID" />
                  <button className="btn-secondary shrink-0" disabled={busy || shown.trim() === r.access.model} onClick={() => void saveModel()}>
                    {busy ? <Spinner /> : null} Save
                  </button>
                </div>
              </Field>
              {error && (
                <p role="alert" className="mt-2 text-[12.5px] text-red">
                  {error}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="mb-3 text-[13.5px] leading-snug text-ink2">
                Create a key at <KeysLink className="text-info" /> and paste it here. It is only used in Residential.
              </p>
              <KeyBox model={r.access?.model} again={!!r.access} onDone={() => setReplace(false)} />
              <p className="mt-2.5 text-[12px] leading-snug text-ink3">{CONSENT}</p>
              {r.access && (
                <button className="btn-ghost btn-sm mt-1.5 !px-0" onClick={() => setReplace(false)}>
                  Keep the saved key
                </button>
              )}
            </>
          )}
          {r.access && (
            <button className="btn-ghost btn-sm mt-1.5 !px-0" onClick={() => confirm("Remove the Claude key of Residential from this device?") && void setAccess(null)}>
              Remove the key
            </button>
          )}
        </section>
        <section>
          <h3 className="hud-section mb-2.5">This device</h3>
          <p className="mb-2.5 text-[13px] leading-snug text-ink2">Residential keeps its jobs, key and documents apart from Commercial, on this device only. They are not part of a Commercial backup.</p>
          <button
            className="btn-secondary btn-sm"
            onClick={() => {
              if (!confirm("Remove every Residential job, the key and both documents from this device? This can’t be undone. Commercial stays as it is.")) return;
              void forgetDocuments().then(clearAll).then(onCleared);
            }}
          >
            Disconnect and clear Residential
          </button>
        </section>
      </div>
    </Sheet>
  );
}
