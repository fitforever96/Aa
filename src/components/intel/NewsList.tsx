"use client";

import { useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { MessageCircleQuestion, Newspaper, RefreshCw } from "lucide-react";
import { ClaudeFix } from "@/components/ClaudeFix";
import { useWakeLock } from "@/components/chat/keepGoing";
import { WorkingCard } from "@/components/chat/Reply";
import { useToast } from "@/components/shell/Toast";
import { Card, SectionTitle } from "@/components/ui";
import { fault, type Fault } from "@/lib/ai/meta";
import { AIError, relTime, useAI, useEngine } from "@/lib/client";
import { playBuildStep, unlockBuildSounds } from "@/lib/chime";
import { fetchNews, savedNews } from "@/lib/intel/news";
import { searching, type Step } from "./steps";
import { SourceLink } from "./Answer";

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** The saved updates and a new search for them. A search stops when the list is no longer `shown`. */
export function useNews(shown: boolean) {
  const engine = useEngine();
  const toast = useToast();
  const news = useLiveQuery(savedNews, []);
  const [step, setStep] = useState<Step | null>(null);
  const [failed, setFailed] = useState<Fault | null>(null);
  const stop = useRef<AbortController | null>(null);
  useWakeLock(!!step);
  useEffect(() => {
    if (!shown) return;
    return () => {
      stop.current?.abort();
      setFailed(null);
    };
  }, [shown]);

  const load = async () => {
    if (step) return;
    setFailed(null);
    if (engine.blocked) return setFailed(fault(engine.blocked, "", null, engine.ai.id));
    unlockBuildSounds();
    const c = new AbortController();
    stop.current = c;
    setStep({ startedAt: Date.now(), search: "" });
    try {
      const n = await fetchNews(c.signal, (search) => setStep((s) => s && { ...s, search }));
      playBuildStep();
      if (!n) toast("Nothing new with a clear date and source this time.", "info");
    } catch (e) {
      if (!c.signal.aborted) setFailed(e instanceof AIError ? e.fault : fault("other"));
    } finally {
      setStep(null);
    }
  };
  return { news, step, failed, load, stop: () => stop.current?.abort() };
}

/** Industry Updates: what changed lately, why it matters to a customer, and where it says so. */
export function NewsList({ web, onAsk, bare, from: { news, step, failed, load, stop } }: { /** The place it stands in has the title. */ bare?: boolean; web: boolean; onAsk: (question: string) => void; from: ReturnType<typeof useNews> }) {
  const AI = useAI().name;
  if (news === undefined) return null;
  const refresh =
    news && !step && web ? (
      <button className="flex min-h-[36px] items-center gap-1.5 text-[13px] font-medium text-red" onClick={() => void load()}>
        <RefreshCw size={13} /> Refresh
      </button>
    ) : undefined;
  return (
    <section aria-label="Industry updates">
      {bare ? refresh && <div className="-mt-2 mb-1.5 flex justify-end">{refresh}</div> : <SectionTitle action={refresh}>Industry updates</SectionTitle>}
      {step && <WorkingCard working={searching(AI, step, "Looking for what’s new", "is choosing what matters")} onStop={stop} />}
      {failed && (
        <Card hud className="msg-in mb-2.5 border-red/40">
          <div role="alert">
            <p className="text-[15px] font-semibold leading-snug">{failed.message}</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink2">{failed.action}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <ClaudeFix kind={failed.kind} />
            <button className="btn-secondary !py-2.5 text-[13.5px]" onClick={() => void load()}>
              <RefreshCw size={15} /> Try again
            </button>
          </div>
        </Card>
      )}
      {!news && !step && !failed && (
        <Card className="flex items-center gap-3.5">
          <Newspaper size={22} className="shrink-0 text-red" />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] leading-snug text-ink2">{web ? "New rules, outbreaks and products that matter to your customers, each with its date and source." : "Web lookups are off in Settings, so there are no updates."}</p>
          </div>
          {web && (
            <button className="btn-secondary shrink-0 !px-4 !py-2.5 text-[13.5px]" onClick={() => void load()}>
              Get updates
            </button>
          )}
        </Card>
      )}
      {news && (
        <>
          <div className="stagger space-y-2.5">
            {news.items.map((i) => (
              <Card key={i.url}>
                <div className="hud-mono text-[10px] uppercase text-ink3">{day(i.date)}</div>
                <h3 className="mt-1 text-[15px] font-semibold leading-snug">{i.title}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink2">{i.summary}</p>
                {i.why && (
                  <p className="mt-2 border-l-2 border-red/60 pl-2.5 text-[13.5px] leading-snug">
                    <span className="sr-only">Why it matters: </span>
                    {i.why}
                  </p>
                )}
                <div className="-mb-1.5 mt-2 flex items-center justify-between gap-3">
                  <SourceLink url={i.url} />
                  <button className="flex min-h-[40px] items-center gap-1.5 text-[13px] font-medium text-red" onClick={() => onAsk(`Tell me more about this and what it means for my customers: ${i.title} (${i.source}, ${day(i.date)})`)}>
                    <MessageCircleQuestion size={14} /> Ask about this
                  </button>
                </div>
              </Card>
            ))}
          </div>
          <p className="mt-2 px-1 text-[12px] text-ink3">Found {relTime(news.at)}. Open the source before you pass something on.</p>
        </>
      )}
    </section>
  );
}
