"use client";

import Link from "next/link";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { ChevronRight, ClipboardCheck, FileText, MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/actions";
import { relTime } from "@/lib/client";
import { frequencyLabel } from "@/lib/engine/frequency";
import { openWithTransition } from "@/lib/motion";
import { usd } from "@/lib/profit/format";
import { chargesOf, UNIT_LABEL } from "@/lib/quote/charges";
import type { Proposal } from "@/lib/types";
import { dealFacts, nextStep, STAGES, stageOf } from "@/lib/desktop/next";
import { openQuestion } from "@/lib/quote/understood";
import { OfficeModel } from "./OfficeModel";
import { artOf, Drawing, nameOf, siteIcon, siteOf, Square, TextLink, workOf } from "./Frame";
import { toolHref } from "./Rail";

const line = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join("  ·  ");

/** Medical and office accounts have a drawing that builds itself. */
const OFFICES = new Set<string>(["healthcare", "small_office"]);

/** The account the rep is working on: what is sold, for how much, how far it is, and the one next step. */
export function Hero({ p }: { p: Proposal }) {
  const office = OFFICES.has(p.property.model),
    art = artOf(p);
  const next = nextStep(p),
    stage = stageOf(p);
  const open = !openQuestion(p)?.blocking;
  const href = next.to === "chat" ? `/compose?id=${p.id}` : toolHref(p.id, next.to);
  const Icon = next.to === "handoff" ? ClipboardCheck : next.to === "chat" ? MessageSquare : FileText;
  return (
    <section className={clsx("psx-box psx-hero", (art || office) && "psx-drawn")} aria-label="Current account">
      {(art || office) && (
        <div className="psx-drawing">
          {office ? <OfficeModel key={p.id} of={p.id} before={art} /> : <Drawing src={art!} />}
        </div>
      )}
      {office && <small className="psx-model-says">Illustrative model</small>}
      <div className="psx-words">
        <div className="psx-kicker">Current account</div>
        <h2 className="psx-account">{nameOf(p)}</h2>
        <p className="psx-sub whitespace-pre-wrap">{line([siteOf(p), workOf(p)])}</p>
      </div>
      <ol className="psx-stages" aria-label="How far the sale is">
        {STAGES.map((s, i) => (
          <li key={s} data-is={i < stage ? "done" : i === stage ? "now" : undefined} aria-current={i === stage ? "step" : undefined}>
            {s}
          </li>
        ))}
      </ol>
      <dl className="psx-deal">
        {dealFacts(p).map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>
              <b title={f.value}>{f.value}</b>
              {f.note && <span title={f.note}>{f.note}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <div className="psx-next">
        <Link href={href} className="btn-primary">
          <Icon size={16} aria-hidden /> {next.label}
        </Link>
        <p>
          <b>Next step</b> {next.why}
        </p>
        <span className="psx-row shrink-0 !gap-5">
          {next.to !== "review" && <TextLink href={toolHref(p.id, "review")}>Proposal</TextLink>}
          <TextLink href={toolHref(p.id, "profit")}>Profitability</TextLink>
          {open && <TextLink href={toolHref(p.id, "negotiate")}>Negotiate</TextLink>}
        </span>
      </div>
    </section>
  );
}

export function RecentRow({ p }: { p: Proposal }) {
  const router = useRouter();
  // Proposals made in the chat reopen in the chat; the rest in the editor.
  const href = p.chat?.length ? `/compose?id=${p.id}` : `/proposal?id=${p.id}`;
  const all = chargesOf(p).filter((c) => c.cents > 0);
  const price = all.find((c) => c.phase === "recurring") ?? all[0];
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        openWithTransition(router.push, href, e.currentTarget);
      }}
    >
      <Square icon={siteIcon(p)} />
      <span className="min-w-0 flex-1">
        <b className="block truncate">{nameOf(p)}</b>
        <span className="block truncate text-[12px] text-ink3">{line([workOf(p), p.programs[0] && frequencyLabel(p.programs[0].frequency), relTime(p.updatedAt)])}</span>
      </span>
      <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
      <span className="w-[130px] shrink-0 text-right">
        {price && (
          <>
            <b className="num block">{usd(price.cents)}</b>
            <span className="block text-[12px] text-ink3">
              {UNIT_LABEL[price.unit]}
              {all.length > 1 && `, ${all.length - 1} more`}
            </span>
          </>
        )}
      </span>
      <ChevronRight aria-hidden />
    </Link>
  );
}
