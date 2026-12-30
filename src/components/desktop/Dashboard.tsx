"use client";

import Link from "next/link";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { ChevronRight, FileText, Handshake } from "lucide-react";
import { Badge } from "@/components/ui";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/actions";
import { relTime } from "@/lib/client";
import { frequencyLabel } from "@/lib/engine/frequency";
import { openWithTransition } from "@/lib/motion";
import { usd } from "@/lib/profit/format";
import { chargesOf, UNIT_LABEL } from "@/lib/quote/charges";
import type { Proposal } from "@/lib/types";
import { artOf, Drawing, nameOf, siteIcon, Square } from "./Frame";
import { toolHref } from "./Rail";

const line = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join("  ·  ");
/** Where it is, when the customer's name doesn't say it already. */
const placeOf = (p: Proposal) => (p.property.name && p.property.name !== nameOf(p) ? p.property.name : [p.property.address.city, p.property.address.state].filter(Boolean).join(", "));
const workOf = (p: Proposal) => (p.programs.length > 1 ? `${p.programs[0].name} and ${p.programs.length - 1} more` : p.programs[0]?.name);

/** The proposal the rep worked on last, with its two most likely next steps. */
export function Hero({ p, negotiable }: { p: Proposal; negotiable: boolean }) {
  const art = artOf(p);
  return (
    <section className={clsx("psx-box psx-hero", art && "psx-drawn")} aria-label="Continue proposal">
      {art && (
        <div className="psx-drawing">
          <Drawing src={art} />
        </div>
      )}
      <div className="psx-words">
        <div className="psx-kicker">Continue proposal</div>
        <h2 className="psx-account">{nameOf(p)}</h2>
        <p className="psx-sub whitespace-pre-wrap">{line([placeOf(p), workOf(p)])}</p>
        <div className="psx-row psx-cta">
          <Link href={toolHref(p.id, "review")} className="btn-primary">
            <FileText size={16} aria-hidden /> Review proposal
          </Link>
          {negotiable && (
            <Link href={toolHref(p.id, "negotiate")} className="btn-secondary">
              <Handshake size={16} aria-hidden /> Negotiate
            </Link>
          )}
        </div>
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
