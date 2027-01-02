"use client";

import { Fragment, useState, type ReactNode } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowUpRight, Copy, FilePlus2 } from "lucide-react";
import { AssistantShell, useReveal } from "@/components/chat/Reply";
import { useToast } from "@/components/shell/Toast";
import { providerLabel } from "@/lib/ai/meta";
import { madeBy } from "@/lib/ai/who";
import { usesMemory } from "@/lib/intel/specialists";
import type { TalkTurn } from "@/lib/intel/talks";

/** "*Supella longipalpa*": names of species come in italics. */
const italic = (s: string) => s.split(/\*([^*\s](?:[^*\n]*[^*\s])?)\*/).map((p, i) => (i % 2 ? <em key={i}>{p}</em> : p));
const bold = (s: string) =>
  s.split("**").map((p, i) =>
    i % 2 ? (
      <strong key={i} className="font-semibold text-white">
        {italic(p)}
      </strong>
    ) : (
      <Fragment key={i}>{italic(p)}</Fragment>
    ),
  );

/** Paragraphs, lists and bold words. Everything else stays the plain text it is. */
export function RichText({ text, ask }: { text: string; /** A list of questions gets this line above it. */ ask?: string }) {
  const out: ReactNode[] = [];
  let items: { n: string; text: string }[] = [];
  const close = () => {
    const questions = !!ask && items.length > 1 && items.every((x) => /\?["”*]*\s*$/.test(x.text));
    if (questions)
      out.push(
        <div key={out.length} className="psx-ask">
          <div className="psx-kicker">{ask}</div>
          <ol className="psx-list">
            {items.map((x, i) => (
              <li key={i}>
                <span className="psx-no num" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0">{bold(x.text)}</span>
              </li>
            ))}
          </ol>
        </div>,
      );
    else if (items.length)
      out.push(
        <ul key={out.length} className="space-y-1.5">
          {items.map((x, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="hud-mono mt-[3px] w-3 shrink-0 text-[11px] text-red">{x.n || "▪"}</span>
              <span className="min-w-0">{bold(x.text)}</span>
            </li>
          ))}
        </ul>,
      );
    items = [];
  };
  for (const line of text.split("\n")) {
    const item = /^\s*(?:[-*•]|(\d{1,2})[.)])\s+(.+)$/.exec(line);
    if (item) items.push({ n: item[1] ?? "", text: item[2] });
    else if (line.trim()) {
      close();
      const heading = /^#{1,6}\s+(.+)$/.exec(line);
      out.push(<p key={out.length}>{heading ? <strong className="font-semibold text-white">{heading[1].replaceAll("**", "")}</strong> : bold(line)}</p>);
    }
  }
  close();
  return <div className="space-y-2.5 break-words text-[15px] leading-relaxed">{out}</div>;
}

/** Only a real web address becomes a link. */
const page = (url: string) => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? { href: u.href, site: u.hostname.replace(/^www\./, "") } : null;
  } catch {
    return null;
  }
};

export function SourceLink({ url, title }: { url: string; title?: string }) {
  const p = page(url);
  if (!p) return null;
  return (
    <a href={p.href} target="_blank" rel="noopener noreferrer" className="flex min-h-[36px] items-center gap-2 text-[12.5px] leading-snug text-ink2 hover:text-ink">
      <ArrowUpRight size={13} className="shrink-0 text-red" aria-hidden />
      <span className="shrink-0 font-medium">{p.site}</span>
      {title && title !== url && <span className="truncate text-ink3">{title}</span>}
    </a>
  );
}

export function Answer({ t, fresh, desk }: { t: TalkTurn; fresh: boolean; /** Inside the card of its question, in the desktop look. */ desk?: boolean }) {
  const toast = useToast();
  const [text, revealed] = useReveal(t.text, fresh, false);
  const [all, setAll] = useState(false);
  const sources = t.sources ?? [];
  const copy = () =>
    void navigator.clipboard?.writeText([t.text.replace(/\*{1,2}([^*\n]+)\*{1,2}/g, "$1"), sources.length ? `Sources:\n${sources.map((s) => s.url).join("\n")}` : ""].filter(Boolean).join("\n\n")).then(
      () => toast("Copied", "ok"),
      () => toast("Couldn't copy. Select the text instead.", "warn"),
    );
  const inside = (
    <>
      <RichText text={text} ask={desk ? "Start the conversation" : undefined} />
      {revealed && (
        <div className={clsx(fresh && "stagger")}>
          {t.note && !desk && (
            <div className="mt-3.5 rounded-xl border border-white/10 bg-surface2/70 p-3">
              <div className="hud-mono text-[10px] uppercase text-ink3">For a proposal</div>
              <p className="mt-1 text-[13.5px] leading-snug text-ink2">{t.note}</p>
              <Link href={`/compose?q=${encodeURIComponent(t.note)}`} className="btn-secondary mt-2.5 !py-2.5 text-[13.5px]">
                <FilePlus2 size={15} /> Start a proposal with this
              </Link>
            </div>
          )}
          {sources.length > 0 ? (
            <div className="mt-3.5 border-t hairline pt-2.5" data-testid="sources">
              <div className="hud-mono text-[10px] uppercase text-ink3">Sources</div>
              {(all ? sources : sources.slice(0, 3)).map((s) => (
                <SourceLink key={s.url} {...s} />
              ))}
              {!all && sources.length > 3 && (
                <button className="hud-mono min-h-[36px] text-[11px] uppercase text-ink3 hover:text-ink" onClick={() => setAll(true)}>
                  {sources.length - 3} more
                </button>
              )}
            </div>
          ) : (
            !t.searched && <p className="mt-3 text-[12.5px] leading-snug text-ink3">{usesMemory(t) ? "Answered from your Master Memory, without a web search." : "Answered without looking anything up."}</p>
          )}
          <div className="-mb-1 mt-1.5 flex items-center justify-between gap-3">
            <span className="hud-mono text-[10px] uppercase text-ink3" data-testid="provider">
              {t.source && `Written by ${providerLabel(t.source)}`}
            </span>
            <button className="hud-mono flex min-h-[40px] items-center gap-1.5 text-[11px] uppercase text-ink3 hover:text-ink" onClick={copy}>
              <Copy size={12} /> Copy
            </button>
          </div>
        </div>
      )}
    </>
  );
  return desk ? (
    inside
  ) : (
    <AssistantShell label={madeBy(t.source?.model).name.toUpperCase()} time={new Date(t.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}>
      {inside}
    </AssistantShell>
  );
}
