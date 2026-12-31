"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Check, ChevronDown, Cloud, CloudOff, ListOrdered, MessageSquare, Sparkles } from "lucide-react";
import { Badge, Spinner } from "@/components/ui";
import { approvalState, STATUS_LABEL, STATUS_TONE } from "@/lib/actions";
import type { Proposal } from "@/lib/types";
import type { DesktopSurface } from "./eligibility";
import { nameOf, TopBar } from "./Frame";
import { toolHref } from "./Rail";

const TITLE: Record<DesktopSurface, string> = { dashboard: "Dashboard", research: "Pest Intelligence", estimates: "Estimates", review: "Proposal review", profit: "Profitability", negotiate: "Negotiation", handoff: "Operations handoff", pages: "Proposal" };

interface Props {
  p: Proposal;
  at: DesktopSurface;
  /** What the app is doing with the words on screen: saving them, saved, or not. */
  saving: "busy" | "saved" | "failed";
  said: string;
  AI: string;
  onShow: (to: DesktopSurface) => void;
  onAsk: () => void;
  steps: { id: number; label: string }[];
  step: number;
  onStep: (n: number) => void;
}

/** The bar over an open proposal: whose it is, whether it is saved, and the way to every step of it. */
export function ProposalTop({ p, at, saving, said, AI, onShow, onAsk, steps, step, onStep }: Props) {
  const status = ["approved", "sent"].includes(p.status) && approvalState(p) === "superseded" ? <Badge tone="warn">Needs new approval</Badge> : <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>;
  return (
    <TopBar
      from={
        at === "review" ? (
          <span title={nameOf(p)}>{nameOf(p)}</span>
        ) : (
          <Link
            href={toolHref(p.id, "review")}
            title={nameOf(p)}
            onClick={(e) => {
              // A new tab or window opens the address. Here the proposal moves by itself, after saving what is typed.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onShow("review");
            }}
          >
            {nameOf(p)}
          </Link>
        )
      }
      at={TITLE[at]}
    >
      <span className="psx-state" role="status">
        {saving === "busy" ? <Spinner size={12} /> : saving === "failed" ? <CloudOff size={13} className="text-red" /> : <Cloud size={13} />}
        <span>
          {said.replace(" on this device", "")}
          {/ on this device$/.test(said) && <span className="psx-long"> on this device</span>}
        </span>
      </span>
      {status}
      <StepMenu steps={steps} step={step} onStep={onStep} />
      <Link href={`/compose?id=${p.id}`} className="btn-secondary btn-sm" aria-label="Open in the proposal engine chat">
        <MessageSquare size={15} /> Chat
      </Link>
      <button type="button" className="btn-secondary btn-sm" onClick={onAsk}>
        <Sparkles size={15} /> Ask {AI}
      </button>
    </TopBar>
  );
}

/** Every step of the proposal, one tap away. */
function StepMenu({ steps, step, onStep }: Pick<Props, "steps" | "step" | "onStep">) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[aria-current=step]")?.focus();
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const pos = steps.findIndex((s) => s.id === step);
  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}
    >
      <button ref={button} type="button" className="btn-secondary btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ListOrdered size={15} /> Edit proposal <ChevronDown size={14} className={clsx("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <nav aria-label="Proposal steps" className="psx-menu">
          {steps.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-current={s.id === step ? "step" : undefined}
              onClick={() => {
                setOpen(false);
                onStep(s.id);
              }}
            >
              <span aria-hidden>{i < pos ? <Check size={12} /> : i + 1}</span>
              {s.label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
