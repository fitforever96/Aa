"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight, ArrowUp, Calculator, ChevronRight, FileUp, ListChecks, MapPinned, Paperclip, Plus, Radar, ScanSearch, Settings as Cog, Sparkles } from "lucide-react";
import { db } from "@/lib/db";
import { relTime, useEngine, useSettings } from "@/lib/client";
import { Badge, Page, SectionTitle, Wordmark } from "@/components/ui";
import { ResidentialIcon } from "@/components/residential/ResidentialIcon";
import { AIPicker } from "@/components/AIPicker";
import { GetReady } from "@/components/GetReady";
import { STATUS_LABEL, STATUS_TONE, createProposal } from "@/lib/actions";
import { STARTER_TEMPLATES } from "@/lib/templates";
import { EXAMPLES } from "@/lib/examples";
import { priceProposal, priceText } from "@/lib/engine/pricing";
import { frequencyLabel } from "@/lib/engine/frequency";
import { useToast } from "@/components/shell/Toast";
import { openWithTransition } from "@/lib/motion";
import { ClaudeStatus } from "@/components/ClaudeStatus";
import { MemoryStatus } from "@/components/MemoryStatus";
import { UnlockPrivateData } from "@/components/UnlockPrivateData";
import { playBuildStart, prepareBuildSounds } from "@/lib/chime";
import { Hero, RecentRow } from "@/components/desktop/Dashboard";
import { StellarEntry } from "@/components/desktop/StellarEntry";
import { Section, TextLink, TopBar } from "@/components/desktop/Frame";
import { useDesktopLook } from "@/components/desktop/useDesktopLook";
import { inUnits } from "@/lib/desktop/scope";
import { useFrame } from "@/lib/desktop/view";
import { useWorkspace } from "@/lib/desktop/workspace";
import { mapsOn } from "@/lib/maps/on";
import { fieldOn } from "@/lib/field/on";
import { FieldCard } from "@/components/field/FieldCard";

export default function Dashboard() {
  const router = useRouter();
  const toast = useToast();
  const settings = useSettings();
  const proposals = useLiveQuery(() => db().proposals.orderBy("updatedAt").reverse().toArray(), []);
  const historicalCount = useLiveQuery(() => db().historical.count(), []);
  const first = settings?.profile.name.split(" ")[0] ?? "";
  // Time-based text is set after mount: the page is pre-rendered at build time.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const hour = now?.getHours() ?? 9;
  const greet = !now ? "Welcome back" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  // The desktop look leads with the account the rep is working on in this tab.
  const desk = useDesktopLook("dashboard");
  const current = useWorkspace(desk);
  const recent = proposals?.filter((p) => p.id !== current?.id) ?? [];
  useFrame(desk ? "dashboard" : null, null);

  const counts = {
    draft: proposals?.filter((p) => p.status === "draft" || p.status === "in_review").length ?? 0,
    awaiting: proposals?.filter((p) => p.status === "awaiting_approval").length ?? 0,
    done: proposals?.filter((p) => ["approved", "sent", "active"].includes(p.status)).length ?? 0,
  };

  const start = async (template?: string) => {
    try {
      const p = await createProposal({ template });
      router.push(`/proposal?id=${p.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not create proposal", "error");
    }
  };

  const date = now ? now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : "\u00a0";
  const examples = EXAMPLES.map((e) => ({ ...e, text: inUnits(e.text) })).map((x) => (
    <Link key={x.title} href={`/compose?q=${encodeURIComponent(x.text)}`} className="card press block p-3.5 text-left">
      <span className="block text-[14px] font-semibold">{x.title}</span>
      <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink3">{x.text}</span>
    </Link>
  ));
  const templates = settings?.recentTemplates.length ? settings.recentTemplates.map((k) => STARTER_TEMPLATES.find((t) => t.key === k)!).filter(Boolean) : STARTER_TEMPLATES.slice(1, 6);
  const templatesTitle = settings?.recentTemplates.length ? "Recently used templates" : "Start from a template";
  // Residential comes directly below Pest Intelligence, here as in the navigation.
  const intel = (
    <Link href="/intel" className="card press col-span-3 flex items-center gap-3.5 p-3.5">
      <Radar size={22} className="shrink-0 text-red" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-tight">Pest Intelligence</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-ink3">Pest questions, photo ID, customer research and industry news</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-ink3" />
    </Link>
  );
  const residential = (
    <Link href="/residential" className="card press col-span-3 flex items-center gap-3.5 p-3.5">
      <ResidentialIcon size={22} className="shrink-0 text-red" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-tight">Residential</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-ink3">Home proposals, BMS comments, work orders and forms</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-ink3" />
    </Link>
  );
  const maps = mapsOn() && (
    <Link href="/maps" className="card press col-span-3 flex items-center gap-3.5 p-3.5">
      <MapPinned size={22} className="shrink-0 text-red" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-tight">Placement maps</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-ink3">Draw a site and mark where each device stands</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-ink3" />
    </Link>
  );
  const kept = (
    <>
      Your proposals are saved on this device only. They are not copied to a cloud or encrypted by the app.{" "}
      <Link href="/settings#backup" className="font-medium text-red">
        Make a backup
      </Link>
    </>
  );
  const stats: [string, number, string][] = [
    ["Drafts", counts.draft, "draft"],
    ["Awaiting approval", counts.awaiting, "awaiting"],
    ["Approved or sent", counts.done, "done"],
  ];

  return (
    <>
      {desk ? (
        <DeskTop />
      ) : (
        <header className="pt-safe px-safe mx-auto flex max-w-6xl items-center justify-between pb-1 pt-4">
          <div className="lg:hidden">
            <Wordmark size={24} />
          </div>
          <div className="hidden lg:block" />
          <Link href="/settings" className="rounded-full p-2 text-ink2 hover:bg-surface2 lg:hidden" aria-label="Settings">
            <Cog size={21} />
          </Link>
        </header>
      )}
      <Page className={desk ? "psx-main" : "!pt-2"}>
        {desk ? (
          <div className="psx-head psx-spread">
            <div className="min-w-0">
              <div className="psx-date">{date}</div>
              <h1 className="psx-h1">
                {greet}
                {first ? "," : ""} <span>{first}</span>
              </h1>
            </div>
            <div className="psx-row shrink-0">
              <span className="psx-dim text-[13px]">Proposal AI</span>
              <AIPicker />
            </div>
          </div>
        ) : (
          <div className="animate-rise">
            <div className="text-[13px] text-ink3">{date}</div>
            <h1 className="mt-0.5 font-display text-[34px] font-bold uppercase leading-[1.02] tracking-tight sm:text-[42px]">
              {greet}
              {first ? "," : ""} <span className="text-red">{first}</span>
            </h1>
          </div>
        )}

        {!desk && (
          <div className="mt-4 flex items-center gap-3">
            <span className="hud-mono text-[10px] uppercase text-ink3">Written by</span>
            <AIPicker className="w-[210px]" />
          </div>
        )}
        <GetReady className={desk ? "mb-[26px]" : "mt-4"} />
        {desk && (
          <>
            {current && <Hero p={current} />}
            <div className="psx-section psx-spread">
              <h2 className="psx-title">Start a proposal</h2>
              <div className="psx-row !gap-5">
                <TextLink icon={ListChecks} onClick={() => void start()}>
                  Step by step
                </TextLink>
                <TextLink icon={Calculator} href="/estimates">
                  Quick estimate
                </TextLink>
                <TextLink icon={Paperclip} href="/import">
                  Import
                </TextLink>
              </div>
            </div>
          </>
        )}
        <CommandBar desk={desk} />
        {desk ? (
          <>
            {proposals?.length === 0 && (
              <Section title="Not sure what to write? Tap one">
                <div className="grid grid-cols-2 gap-4">{examples}</div>
              </Section>
            )}
            {!!recent.length && (
              <Section
                title={current ? "Other recent proposals" : "Recent proposals"}
                tools={
                  <>
                    {stats.map(([label, n, filter]) => (
                      <Link key={label} href={`/library?filter=${filter}`} className="psx-link">
                        <b className="num text-white">{n}</b> {label}
                      </Link>
                    ))}
                    <Link href="/library" className="psx-link">
                      View all <ChevronRight aria-hidden />
                    </Link>
                  </>
                }
              >
                <div className="psx-box psx-recent">
                  {recent.slice(0, 6).map((p) => (
                    <RecentRow key={p.id} p={p} />
                  ))}
                </div>
              </Section>
            )}
            <Section title={templatesTitle} tools={<TextLink href="/new">All templates</TextLink>}>
              <div className="grid grid-cols-5 gap-4">
                {templates.slice(0, 5).map((t) => (
                  <button key={t.key} onClick={() => void start(t.key)} className="card p-4 text-left">
                    <span className="block text-[14px] font-bold leading-tight">{t.name}</span>
                    <span className="mt-1.5 block text-[12.5px] leading-snug text-ink3">{t.description}</span>
                  </button>
                ))}
              </div>
            </Section>
            {historicalCount === 0 && <UnlockPrivateData className="mt-[26px]" />}
            <div className="mt-[26px] grid grid-cols-2 items-center gap-x-8">
              <div className="psx-original grid gap-2.5">
                {intel}
                {residential}
              </div>
              <p className="text-[12.5px] leading-relaxed text-ink3">{kept}</p>
            </div>
          </>
        ) : (
          <>
            <div className="stagger mt-3 grid grid-cols-3 gap-2.5">
              <button onClick={() => start()} className="card press flex flex-col items-start gap-2 p-3.5 text-left">
                <Plus size={20} className="text-red" />
                <span className="text-[13px] font-semibold leading-tight">Step by step</span>
              </button>
              <Link href="/estimates" className="card press flex flex-col items-start gap-2 p-3.5">
                <Calculator size={20} className="text-red" />
                <span className="text-[13px] font-semibold leading-tight">Quick estimate</span>
              </Link>
              <Link href="/import" className="card press flex flex-col items-start gap-2 p-3.5">
                <FileUp size={20} className="text-red" />
                <span className="text-[13px] font-semibold leading-tight">Import proposal</span>
              </Link>
              {intel}
              {residential}
              {maps}
              {fieldOn() && <FieldCard />}
            </div>

            {!!proposals?.length && (
              <div className="stagger mt-6 grid grid-cols-3 gap-2.5">
                {stats.map(([l, v, filter]) => (
                  <Link key={l} href={`/library?filter=${filter}`} className="card relative overflow-hidden p-3.5">
                    <div className="num font-display text-[30px] font-bold leading-none">{v}</div>
                    <div className="mt-1.5 text-[12px] font-medium leading-tight text-ink3">{l}</div>
                  </Link>
                ))}
              </div>
            )}

            {proposals?.length === 0 && (
              <>
                <SectionTitle>Not sure what to write? Tap one</SectionTitle>
                <div className="stagger grid gap-2 sm:grid-cols-2">{examples}</div>
              </>
            )}

            {!!proposals?.length && (
              <SectionTitle
                action={
                  <Link href="/library" className="text-[13px] font-medium text-red">
                    All proposals
                  </Link>
                }
              >
                Recently edited
              </SectionTitle>
            )}
            {!!proposals?.length && (
              <div className="stagger card divide-hair overflow-hidden">
                {proposals.slice(0, 6).map((p) => {
                  const r = priceProposal(p)[0];
                  const price = priceText(r);
                  return (
                    <Link
                      key={p.id}
                      href={p.chat?.length ? `/compose?id=${p.id}` : `/proposal?id=${p.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        // Proposals made in the chat reopen in the chat; the rest in the editor.
                        openWithTransition(router.push, p.chat?.length ? `/compose?id=${p.id}` : `/proposal?id=${p.id}`, e.currentTarget);
                      }}
                      className="row-press flex items-center gap-3 px-4 py-3.5 hover:bg-surface2/60"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-semibold">{p.customer.name || p.property.name || p.title}</div>
                        <div className="mt-0.5 truncate text-[12.5px] text-ink3">
                          {p.property.name && p.customer.name !== p.property.name ? `${p.property.name} · ` : ""}
                          {p.programs[0] ? frequencyLabel(p.programs[0].frequency) : ""} · {relTime(p.updatedAt)}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {price ? <span className="num text-[14px] font-semibold">{price}</span> : null}
                        <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            <SectionTitle>{templatesTitle}</SectionTitle>
            <div className="scrollbar-none -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
              {templates.map((t) => (
                <button key={t.key} onClick={() => start(t.key)} className="card w-[200px] shrink-0 p-4 text-left transition active:scale-[0.98]">
                  <div className="text-[14px] font-semibold leading-tight">{t.name}</div>
                  <div className="mt-1 text-[12px] leading-snug text-ink3">{t.description}</div>
                </button>
              ))}
              <Link href="/new" className="card flex w-[140px] shrink-0 items-center justify-center p-4 text-[13px] font-semibold text-red">
                All templates
              </Link>
            </div>
            {historicalCount === 0 && <UnlockPrivateData className="mt-6" />}
            <p className="mt-6 px-1 text-[12px] leading-relaxed text-ink3">{kept}</p>
          </>
        )}
      </Page>
    </>
  );
}

/** The desktop's top bar says which AI is connected, on every screen in the same place. */
function DeskTop() {
  const engine = useEngine();
  return (
    <TopBar from={<span>Workspace</span>} at="Dashboard">
      {process.env.NEXT_PUBLIC_STELLAR_INTEL !== "off" && <StellarEntry />}
      <span className="psx-state !mr-0 !gap-3">
        <ClaudeStatus engine={engine} />
        <MemoryStatus />
      </span>
    </TopBar>
  );
}

/** The main way in: ask for a proposal in plain words; the proposal engine builds it right away. */
function CommandBar({ desk }: { desk: boolean }) {
  const router = useRouter();
  const engine = useEngine();
  const [q, setQ] = useState("");
  // Ready the build sounds after the intro so the tap can play them instantly.
  useEffect(() => {
    const t = setTimeout(prepareBuildSounds, 5500);
    return () => clearTimeout(t);
  }, []);
  const go = () => {
    const text = q.trim();
    if (!text) return router.push("/compose");
    playBuildStart();
    router.push(`/compose?q=${encodeURIComponent(text)}&go=1`);
  };
  return (
    <div className={desk ? undefined : "mt-5"}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
        className={desk ? "psx-box psx-compose" : "card card-hud dock-panel animate-rise flex items-end gap-1.5 p-1.5"}
      >
        {!desk && (
          <span className="mb-[11px] ml-2.5 shrink-0 text-red">
            <Sparkles size={19} />
          </span>
        )}
        <textarea
          rows={desk ? 1 : 2}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            // One line until there is more to read. Browsers that don't grow the box by themselves are told to.
            if (desk && !CSS.supports("field-sizing", "content")) {
              e.target.style.height = "auto";
              e.target.style.height = `${e.target.scrollHeight}px`;
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
              e.preventDefault();
              go();
            }
          }}
          placeholder={desk ? "What did you find on site? Type or paste your inspection notes…" : "Describe the job: who, where, what they need and the price"}
          className={desk ? "outline-none" : "min-h-[52px] flex-1 resize-none bg-transparent px-1 py-2.5 text-[16px] leading-[1.35] text-ink outline-none placeholder:text-ink3"}
          aria-label="Describe the proposal you need"
        />
        {desk ? (
          <div className="psx-spread">
            <div className="psx-row">
              <TextLink icon={Paperclip} href={q.trim() ? `/compose?q=${encodeURIComponent(q.trim())}` : "/compose"}>
                Attach photos or files
              </TextLink>
              <span className="psx-dim" aria-hidden>
                ·
              </span>
              <TextLink icon={ScanSearch} href="/intel">
                Ask Pest Intelligence
              </TextLink>
            </div>
            <button type="submit" data-silent className="btn-secondary btn-sm">
              <ArrowRight size={16} /> Start draft
            </button>
          </div>
        ) : (
          <button type="submit" data-silent className={q.trim() ? "send-ready flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red text-white shadow-lg shadow-red/25" : "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface3 text-ink2"} aria-label={q.trim() ? "Build it" : "Open the proposal engine"}>
            <ArrowUp size={21} strokeWidth={2.4} />
          </button>
        )}
      </form>
      {!desk && (
        <div className="mt-2 flex items-center justify-between px-1">
          <div className="hud-mono flex min-h-[32px] flex-wrap items-center gap-x-3 text-[10px] uppercase text-ink3">
            <ClaudeStatus engine={engine} />
            <MemoryStatus />
          </div>
          <Link href="/compose" className="text-[12.5px] font-medium text-red">
            Attach photos or files
          </Link>
        </div>
      )}
    </div>
  );
}
