"use client";

import { RotateCcw } from "lucide-react";
import { ClaudeFix, useKeyHere } from "@/components/ClaudeFix";
import { Callout, Card, MoneyField, NumberField, Segmented, Select, Spinner, TextArea } from "@/components/ui";
import { NEEDS_SETUP, useAI } from "@/lib/client";
import { fault, type Fault } from "@/lib/ai/meta";
import { pricesOf, priceText } from "@/lib/negotiation/moves";
import type { Way } from "@/lib/negotiation/store";
import { UNIT_LABEL } from "@/lib/quote/charges";
import type { Proposal } from "@/lib/types";
import type { Negotiation } from "./useNegotiation";

/** Claude couldn't answer. The words stay, nothing is written in its place unless that is chosen here. */
export function ClaudeProblem({ f, onRetry, instead, onInstead, note }: { f: Fault; onRetry: () => void; instead: string; onInstead: () => void; note: string }) {
  const setup = NEEDS_SETUP.has(f.kind);
  const keyHere = useKeyHere(f.kind);
  return (
    <div role="alert" className="rounded-xl border border-red/40 bg-red/[0.06] p-3.5">
      <p className="text-[14px] font-semibold leading-snug">{f.message}</p>
      <p className="mt-0.5 text-[13px] leading-snug text-ink2">{f.action}</p>
      {keyHere && (
        <div className="mt-3">
          <ClaudeFix kind={f.kind} onConnected={onRetry} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {setup && !keyHere && <ClaudeFix kind={f.kind} />}
        <button className={`${setup ? "btn-secondary" : "btn-primary"} !py-2.5 text-[13.5px]`} onClick={onRetry}>
          <RotateCcw size={15} /> Retry
        </button>
      </div>
      <div className="mt-3 border-t hairline pt-2.5">
        <button className="py-1 text-left text-[13px] font-medium text-ink2 underline decoration-white/20 underline-offset-4 hover:text-ink" onClick={onInstead}>
          {instead}
        </button>
        <p className="text-[12px] leading-snug text-ink3">{note}</p>
      </div>
    </div>
  );
}

/** Three ways to say what was asked: the customer's own message, a discount, or a change in the rep's words. */
export function RequestForm({ p, n, bare }: { p: Proposal; n: Negotiation; /** The page says what this is for in its own place. */ bare?: boolean }) {
  const AI = useAI().name;
  const t = n.talk!;
  const all = pricesOf(p);
  const one = all.find((c) => c.id === t.off.chargeId) ?? (all.length === 1 ? all[0] : undefined);
  const way = (v: Way) => n.update((x) => void (x.way = v));
  return (
    <div className="space-y-4">
      {!bare && <p className="text-[14px] leading-relaxed text-ink2">See what each answer costs before you give one. Nothing here changes the proposal until you apply it.</p>}
      <Card className="space-y-4">
        <Segmented value={t.way} onChange={way} options={[{ value: "message", label: "Message" }, { value: "discount", label: "Discount" }, { value: "change", label: "Describe" }]} />
        {t.way === "message" && <TextArea label="What did the customer write?" rows={5} value={t.message} onChange={(v) => n.update((x) => void (x.message = v))} placeholder="Paste their message here." />}
        {t.way === "change" && (
          <div>
            <TextArea label="What do they want to change?" rows={4} value={t.message} onChange={(v) => n.update((x) => void (x.message = v))} placeholder="For example: weekly visits, 20 more stations, or a longer agreement." hint={`Leave out your costs and margin. These words go to ${AI}.`} />
            {n.leak && <p className="mt-1.5 text-[13px] leading-snug text-warn">“{n.leak}” is internal. Take it out before this goes to {AI}.</p>}
          </div>
        )}
        {t.way === "discount" && (
          <div className="space-y-3.5">
            <Segmented size="sm" value={t.off.by} onChange={(v) => n.update((x) => void (x.off.by = v))} options={[{ value: "pct", label: "Percent off" }, { value: "price", label: "New price" }]} className="max-w-[260px]" />
            {all.length > 1 && <Select label="Which price" value={t.off.chargeId ?? ""} onChange={(v) => n.update((x) => void (x.off.chargeId = v || null))} options={[{ value: "", label: t.off.by === "pct" ? "Every price" : "Choose a price" }, ...all.map((c) => ({ value: c.id, label: `${c.label}, ${priceText(c)}` }))]} />}
            {t.off.by === "pct" ? (
              <NumberField label="Discount" value={t.off.pct} onChange={(v) => n.update((x) => void (x.off.pct = v))} allowNull decimal max={100} suffix="%" className="max-w-[180px]" hint={one ? `Now ${priceText(one)}` : undefined} />
            ) : (
              <MoneyField label={one ? `New price ${UNIT_LABEL[one.unit]}` : "New price"} cents={t.off.cents} onChange={(v) => n.update((x) => void (x.off.cents = v))} className="max-w-[200px]" hint={one ? `Now ${priceText(one)}` : undefined} />
            )}
            {!all.length && <Callout tone="warn">This quote has no price to change yet. Set one in Pricing first.</Callout>}
          </div>
        )}
      </Card>
      {n.reading && (
        <div role="status" className="flex items-center gap-3 rounded-xl border hairline px-4 py-3 text-[14px]">
          <Spinner size={16} /> <span className="flex-1">{AI} is reading the request</span>
          <button className="btn-ghost btn-sm" onClick={n.stop}>
            Stop
          </button>
        </div>
      )}
      {!n.reading && (n.problem || (t.way !== "discount" && n.engine.known && n.engine.blocked)) && (
        <ClaudeProblem f={n.problem ?? fault(n.engine.blocked!, "", null, n.engine.ai.id)} onRetry={() => void n.read()} instead="Read it on this device instead" onInstead={() => void n.read({ local: true })} note={`Without ${AI} the app understands plain requests only. This applies to this request only.`} />
      )}
    </div>
  );
}
