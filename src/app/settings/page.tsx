"use client";

import { onDesktop, perService } from "@/lib/desktop/scope";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, ChevronRight, Download, Plus, Trash2, Upload } from "lucide-react";
import { db, exportBackup, updateSettings } from "@/lib/db";
import { downloadBlob, relTime, useAILast, useAIStatus, useEngine, useSettings } from "@/lib/client";
import { saveProfile } from "@/lib/actions";
import { Badge, Card, More, Page, PageHeader, SectionTitle, Select, Spinner, TextField, Toggle, NumberField, TypedInput } from "@/components/ui";
import { useToast } from "@/components/shell/Toast";
import { formatMoney } from "@/lib/engine/money";
import { ClaudeStatus } from "@/components/ClaudeStatus";
import { UnlockPrivateData } from "@/components/UnlockPrivateData";
import { EngineTest } from "@/components/EngineTest";
import { AIPicker } from "@/components/AIPicker";
import { ClaudeKeySetup } from "@/components/ClaudeKeySetup";
import { maySend, setAccess } from "@/lib/ai/who";
import { SellRate } from "@/components/settings/SellRate";
import { IntroSoundToggle } from "@/components/IntroSoundToggle";
import { readBackup, RestoreSheet, type BackupFile } from "@/components/settings/RestoreSheet";
import { FieldSettings } from "@/components/field/FieldSettings";
import { fieldOn } from "@/lib/field/on";
import type { Settings } from "@/lib/types";

/** Built into the writer and the checks of both engines. */
const RULES = [
  "No response time in hours, and never a 24-hour on-site promise",
  "No promise of elimination, compliance, refunds or unlimited service",
  "No National Accounts claim because a customer is in several states",
  "No program name, such as Gold Medal, unless you ask for it or it is in the approved scope",
  "No signature page and no yearly total unless you ask for it",
  "Every frequency has its reason, and every rotation adds up",
  "Rodent programs are reviewed after 60 days",
  "Birds are kept away without harming them, and wildlife methods are checked for what the law allows",
  "Formal bids get a list of every requirement",
  "Plain and direct wording, without buzzwords or exclamation marks",
];

const Anchor = ({ id }: { id: string }) => <div id={id} className="scroll-mt-24" />;

export default function SettingsPage() {
  const s = useSettings();
  const ai = useAIStatus();
  const engine = useEngine();
  const AI = engine.ai;
  const last = useAILast();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<BackupFile | null>(null);
  const version = useLiveQuery(async () => (s ? db().assumptionVersions.get(s.activeAssumptionsVersionId) : undefined), [s?.activeAssumptionsVersionId]);
  const counts = useLiveQuery(async () => ({ proposals: await db().proposals.count(), docs: await db().knowledge.count(), assets: await db().assets.count() }), []);
  const memoryWords = useLiveQuery(async () => (await db().knowledge.get("doc_master_memory"))?.text?.trim().split(/\s+/).length ?? 0, []);
  // A link to one part of this page arrives before the saved settings do.
  const ready = !!s;
  useEffect(() => {
    if (ready && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [ready]);
  if (!s) return null;
  const save = (fn: (x: Settings) => void) => void updateSettings(fn);
  const failed = last?.failed && (!last.ok || last.failed.at > last.ok.at) ? last.failed : null;
  const a = version?.assumptions;

  const backup = async () => {
    setBusy(true);
    try {
      const b = await exportBackup();
      downloadBlob(new Blob([JSON.stringify(b)], { type: "application/json" }), `orkin-proposal-studio-backup-${new Date().toISOString().slice(0, 10)}.json`);
      toast("Backup saved. Keep it somewhere safe: it holds customers and prices.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "The backup couldn’t be made. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  const choose = async (f: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!f) return;
    try {
      setFile(await readBackup(f));
    } catch (e) {
      toast(e instanceof Error ? e.message : "This file couldn’t be read.", "error");
    }
  };

  return (
    <>
      <PageHeader title="Settings" eyebrow="You, your AI and your data" back="/" />
      <Page>
        <SectionTitle>You</SectionTitle>
        <div className="space-y-2.5">
          {/* Proposals started before the name was known get it when a field is left. */}
          <div onBlur={() => void saveProfile()}>
            <Card className="grid gap-3 sm:grid-cols-2">
              <TextField label="Name" autoComplete="name" value={s.profile.name} onChange={(v) => save((x) => void (x.profile.name = v))} />
              <TextField label="Professional title" autoComplete="organization-title" value={s.profile.title} onChange={(v) => save((x) => void (x.profile.title = v))} />
              <TextField label="Phone" type="tel" autoComplete="tel" value={s.profile.phone} onChange={(v) => save((x) => void (x.profile.phone = v))} />
              <TextField label="Email (shown on proposals)" type="email" autoComplete="email" value={s.profile.email} onChange={(v) => save((x) => void (x.profile.email = v))} />
              <p className="text-[12.5px] text-ink3 sm:col-span-2">On every proposal, so the customer knows who to call.</p>
            </Card>
          </div>
          <More label="Company line, branch and co-authors" note={[s.profile.company, s.profile.branch, ...s.profile.coAuthors.map((c) => c.name)].filter(Boolean).join(", ")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Company line" value={s.profile.company} onChange={(v) => save((x) => void (x.profile.company = v))} />
              <TextField label="Branch" value={s.profile.branch} onChange={(v) => save((x) => void (x.profile.branch = v))} />
              <div className="sm:col-span-2">
                <span className="field-label">Co-authors you can add to a proposal</span>
                {s.profile.coAuthors.map((c, i) => (
                  <div key={i} className="mb-2 grid grid-cols-[1fr_1fr_auto] gap-2">
                    <TypedInput value={c.name} placeholder="Name" aria-label="Co-author name" onChange={(v) => save((x) => void (x.profile.coAuthors[i].name = v))} />
                    <TypedInput value={c.title} placeholder="Title" aria-label="Co-author title" onChange={(v) => save((x) => void (x.profile.coAuthors[i].title = v))} />
                    <button className="btn-ghost btn-sm" onClick={() => save((x) => void x.profile.coAuthors.splice(i, 1))} aria-label="Remove co-author"><Trash2 size={15} /></button>
                  </div>
                ))}
                <button className="btn-ghost btn-sm" onClick={() => save((x) => void x.profile.coAuthors.push({ name: "", title: "", phone: "", email: "" }))}><Plus size={14} /> Co-author</button>
              </div>
              <p className="text-[12px] text-ink3 sm:col-span-2">The ORKIN name is used throughout. The round Orkin logo isn’t included unless you provide and authorize it.</p>
            </div>
          </More>
        </div>

        <Anchor id="ai" />
        <SectionTitle action={<ClaudeStatus engine={engine} className="text-[12.5px] text-ink3" />}>Your AI</SectionTitle>
        <div className="space-y-2.5">
          <Card className="space-y-3">
            <AIPicker />
            {ai?.mode === "server" ? (
              <div className="flex items-center justify-between gap-3">
                <div className="text-[14px]">Connected through your company’s server</div>
                <Badge tone="ok">{ai.model}</Badge>
              </div>
            ) : (
              <ClaudeKeySetup settings={s} />
            )}
            {(last?.ok || failed) && (
              <p className="text-[12.5px] leading-snug text-ink3">
                {last?.ok && `Last answer ${relTime(last.ok.at)}, from ${last.ok.model}.`}
                {failed && (
                  <span className="text-warn">
                    {last?.ok && " "}
                    Last problem {relTime(failed.at)}: {failed.message}
                  </span>
                )}
              </p>
            )}
            <Toggle checked={maySend(s, AI.id)} onChange={(v) => save((x) => setAccess(x, AI.id, { consent: v }))} label={`Send what I type and attach to ${AI.name}`} description={`It goes to ${AI.recipient}, when you press send. Without this ${AI.name} can’t write anything.`} />
            {ai?.passcodeRequired && <TextField label="Access passcode" type="password" value={s.ai.accessToken} onChange={(v) => save((x) => void (x.ai.accessToken = v))} hint="From whoever set up your company’s server. Stays on this device and is never in a backup." />}
          </Card>
          {ai?.configured && maySend(s, AI.id) && (
            <More label="Check that everything works" note={`A made-up customer goes through the whole app with real ${AI.name}`}>
              <EngineTest />
            </More>
          )}
          <More label="What is sent, and what stays here">
            <ul className="space-y-2.5 text-[13.5px] leading-snug text-ink2">
              {[
                "Your proposals, prices, photos and settings are kept on this device only. The app doesn’t copy them to a cloud and doesn’t encrypt them itself, so save a backup now and then.",
                `${AI.name} gets what you type and attach, the facts of the proposal you are working on, and your master memory when it is loaded. It never gets your hourly rate, your costs, your margin or your notes. The AI you didn’t pick gets nothing.`,
                "Looking something up on the web sends the topic and a short description of the site.",
                "Importing a file sends its text or the pages you choose.",
                `Your keys stay on this device and are never in a backup. Anyone who can unlock this device could use them, so set a monthly spending limit in the ${AI.console}.`,
              ].map((x) => (
                <li key={x} className="flex gap-2.5">
                  <Check size={14} className="mt-0.5 shrink-0 text-ink3" /> {x}
                </li>
              ))}
            </ul>
          </More>
          <More label="Web lookups and who may write" note={`Web lookups ${s.ai.researchEnabled ? "on" : "off"}, ${engine.required ? `only ${AI.name} writes` : "the offline writer may write"}`}>
            <div className="space-y-3">
              <Toggle checked={s.ai.researchEnabled} onChange={(v) => save((x) => void (x.ai.researchEnabled = v))} label={`Let ${AI.name} look things up on the web`} description="orkin.com first, then EPA, CDC, USDA, OSHA and university extension sites." />
              <Toggle checked={engine.required} onChange={(v) => save((x) => void (x.ai.requireClaude = v))} label={`Only ${AI.name} writes`} description={`If ${AI.name} can’t answer, your request is kept and nothing is written in its place. Leave this on.`} />
            </div>
          </More>
        </div>

        <Anchor id="private" />
        <SectionTitle>Your master memory</SectionTitle>
        <div className="space-y-2.5">
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[14px] leading-snug">{memoryWords ? `${AI.name} follows your master memory in everything it writes.` : `Load your master memory, and ${AI.name} writes to your own standard.`}</p>
              {memoryWords ? <Badge tone="ok">Loaded</Badge> : <Badge tone="warn">Not loaded</Badge>}
            </div>
            {!memoryWords && (
              <>
                <p className="text-[13px] leading-snug text-ink2">It is encrypted together with your past prices. Enter your passcode once on this device.</p>
                <UnlockPrivateData compact />
              </>
            )}
            {ai?.mode === "server" && <p className="text-[12.5px] text-ink3">Your company’s server adds its own standard as well.</p>}
          </Card>
          <More label="Rules that always hold" note="With or without a master memory">
            <ul className="space-y-2 text-[13.5px] leading-snug text-ink2">
              {RULES.map((x) => (
                <li key={x} className="flex gap-2.5">
                  <Check size={14} className="mt-0.5 shrink-0 text-ok" /> {x}
                </li>
              ))}
            </ul>
          </More>
          {!!memoryWords && (
            <More label="Load it again" note="After a change, or on a new device">
              <p className="mb-3 text-[13px] leading-snug text-ink2">Your master memory and your past prices are encrypted. Enter your passcode to load the latest ones.</p>
              <UnlockPrivateData compact />
            </More>
          )}
        </div>

        <Anchor id="backup" />
        <SectionTitle>Backup</SectionTitle>
        <Card className="space-y-3">
          <p className="text-[14px] leading-snug text-ink2">Everything is on this device only.{counts ? ` That is ${counts.proposals} ${counts.proposals === 1 ? "proposal" : "proposals"}, ${counts.docs} ${counts.docs === 1 ? "document" : "documents"} and ${counts.assets} ${counts.assets === 1 ? "picture" : "pictures"}.` : ""} Save a backup before you change phones.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={busy} onClick={() => void backup()}>{busy ? <Spinner /> : <Download size={16} />} Save a backup</button>
            <button className="btn-secondary" disabled={busy} onClick={() => fileRef.current?.click()}><Upload size={16} /> Restore a backup</button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="Backup file" onChange={(e) => void choose(e.target.files?.[0])} />
          </div>
          <p className="text-[12.5px] leading-snug text-ink3">The file isn’t encrypted and holds customers and prices, so keep it somewhere protected. Your AI keys, costs and profit worksheets are never in it.</p>
        </Card>
        <RestoreSheet file={file} onClose={() => setFile(null)} />

        <Anchor id="rate" />
        <SectionTitle>Prices and time</SectionTitle>
        <div className="space-y-2.5">
          {a && <SellRate key={a.laborRateCentsPerHour} assumptions={a} />}
          <Link href="/knowledge?tab=assumptions" className="card row-press flex items-center justify-between gap-3 p-4">
            <div>
              <div className="text-[14.5px] font-semibold">Time standards for planning</div>
              {a && (
                <div className="text-[12.5px] leading-snug text-ink3">
                  {a.tinCatServiceMinutes} min per Tin Cat, {a.baitStationServiceMinutes} min per exterior station. They never change a price.
                </div>
              )}
            </div>
            <ChevronRight className="shrink-0 text-ink3" />
          </Link>
          <Link href="/knowledge?tab=equipment" className="card row-press flex items-center justify-between gap-3 p-4">
            <div>
              <div className="text-[14.5px] font-semibold">Equipment prices</div>
              <div className="text-[12.5px] text-ink3">What each device costs the customer, and how long it takes</div>
            </div>
            <ChevronRight className="shrink-0 text-ink3" />
          </Link>
        </div>

        <SectionTitle>Every new proposal</SectionTitle>
        <div className="space-y-2.5">
          <More label="What it starts with" note={[s.defaults.billingMethod === "per_visit" ? `Priced ${perService()}` : "Priced per month", `${s.defaults.technicians} ${s.defaults.technicians === 1 ? "technician" : "technicians"}`, s.guarantee.includeByDefault ? "with the Triple Guarantee" : "guarantee only when you ask"].join(", ")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Price" value={s.defaults.billingMethod} onChange={(v) => save((x) => void (x.defaults.billingMethod = v))} options={[{ value: "per_visit", label: onDesktop() ? "Per completed service" : "Per completed visit" }, { value: "fixed_monthly", label: "The same amount every month" }]} />
              <NumberField label="Technicians" value={s.defaults.technicians} min={1} stepper onChange={(v) => save((x) => void (x.defaults.technicians = v ?? 1))} />
              <div className="sm:col-span-2">
                <Toggle checked={s.guarantee.includeByDefault} onChange={(v) => save((x) => void (x.guarantee.includeByDefault = v))} label="Add the Triple Guarantee" description="Only when it applies to the customer’s agreement. The agreement always decides, and the wording is never extended." />
              </div>
            </div>
          </More>
          <More label="What is never included" note={s.defaultExclusions.filter(Boolean).join(" ") || "Nothing listed"}>
            <p className="mb-3 text-[13px] leading-snug text-ink2">Listed under “Not included” in every new proposal. You can change it there.</p>
            {s.defaultExclusions.map((e, i) => (
              <div key={i} className="mb-2 flex gap-2">
                <textarea className="input min-h-[60px]" aria-label={`Exclusion ${i + 1}`} value={e} onChange={(ev) => save((x) => void (x.defaultExclusions[i] = ev.target.value))} />
                <button className="btn-ghost btn-sm" onClick={() => save((x) => void x.defaultExclusions.splice(i, 1))} aria-label={`Remove exclusion ${i + 1}`}><Trash2 size={15} /></button>
              </div>
            ))}
            <button className="btn-ghost btn-sm" onClick={() => save((x) => void x.defaultExclusions.push(""))}><Plus size={14} /> Add one</button>
          </More>
          <More label="The classic layout" note="Cover and page direction, only when you choose that layout">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Cover" value={s.defaults.coverStyle} onChange={(v) => save((x) => void (x.defaults.coverStyle = v))} options={[{ value: "executive_charcoal", label: "Executive Charcoal" }, { value: "corporate_white", label: "Corporate White" }, { value: "property_showcase", label: "Property Showcase" }]} />
              <Select label="Pages" value={s.defaults.pageOrientation} onChange={(v) => save((x) => void (x.defaults.pageOrientation = v))} options={[{ value: "landscape", label: "Landscape" }, { value: "portrait", label: "Portrait" }]} />
            </div>
          </More>
        </div>

        {fieldOn() && (
          <>
            <Anchor id="field" />
            <SectionTitle>Field Intelligence</SectionTitle>
            <FieldSettings />
          </>
        )}

        <SectionTitle>This device</SectionTitle>
        <div className="space-y-2.5">
          <More label="Sounds" note="Launch sounds and soft clicks">
            <IntroSoundToggle />
          </More>
          <More label="Put the app on your iPhone" note="An icon on the Home Screen, full screen, without a browser">
            <ol className="space-y-2 text-[13.5px] leading-relaxed text-ink2">
              <li>1. Open this page in Safari.</li>
              <li>2. Tap Share, then Add to Home Screen.</li>
              <li>3. Open Proposal Studio from its icon. The icon keeps its own data, so connect your AI there, or save a backup in Safari and restore it in the app.</li>
            </ol>
          </More>
        </div>
      </Page>
    </>
  );
}
