"use client";

import { useRef, useState } from "react";
import clsx from "clsx";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronDown, ImagePlus } from "lucide-react";
import { Badge, Callout, Select, Sheet, Spinner } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { useToast } from "@/components/shell/Toast";
import { useEngine, useAI } from "@/lib/client";
import { addPicture, choosePicture, deletePicture, describePicture, lookAtNew, markPicture, placePicture } from "@/lib/composer/pictures";
import { findingsOf } from "@/lib/composer/facts";
import { db } from "@/lib/db";
import { captionOf, isPlan, markOn, picturesIn, status, SUBJECT_LABEL, usedIn, whyNot } from "@/lib/pictures";
import type { Asset, ID, PictureSubject, Proposal } from "@/lib/types";

type Used = { id: ID; page: number | null }[];
type Commit = (run: () => Promise<Proposal>) => Promise<Proposal>;
const alone: Commit = (run) => run();

export const usePictures = (proposalId: ID): Asset[] => {
  const all = useLiveQuery(() => db().assets.where("proposalId").equals(proposalId).toArray(), [proposalId]);
  return picturesIn(all ?? []);
};

/** What a picture is doing in the document right now. */
function stateOf(p: Proposal, a: Asset, used: Used | null): { text: string; tone: "ok" | "warn" | "neutral" } {
  const at = used?.find((u) => u.id === a.id);
  if (at) return { text: at.page ? `On page ${at.page}` : "In the document", tone: "ok" };
  const no = status(p, a);
  if (!no) return { text: "Not used", tone: "neutral" };
  if (no === "you left it out") return { text: "Left out by you", tone: "neutral" };
  if (no === "not looked at yet") return { text: "Not looked at yet", tone: "warn" };
  return { text: `Left out: ${no}`, tone: "neutral" };
}

/** The pictures of a proposal in one line under its pages. */
export function PicturesRow({ proposal, used, commit }: { proposal: Proposal; used: Used | null; commit?: Commit }) {
  const list = usePictures(proposal.id);
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  const inside = used ? list.filter((a) => used.some((u) => u.id === a.id)).length : 0;
  return (
    <div role="group" aria-label="Pictures" className="flex items-center gap-3 border-t hairline px-4 py-3 text-[13.5px]">
      <span className="flex shrink-0 -space-x-2" aria-hidden>
        {list.slice(0, 3).map((a) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={a.id} src={a.dataUrl} alt="" className={clsx("h-8 w-8 rounded-lg border-2 border-surface object-cover", !!status(proposal, a) && "opacity-40")} />
        ))}
      </span>
      <span className="min-w-0 flex-1 text-ink2">
        {list.length} {list.length === 1 ? "picture" : "pictures"}, {inside === list.length ? (inside === 1 ? "in the document" : "all in the document") : `${inside || "none"} in the document`}
      </span>
      <button className="btn-secondary !py-2 text-[13px]" onClick={() => setOpen(true)}>
        Pictures
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Pictures" side tall>
        <PictureList proposal={proposal} used={used} commit={commit} />
      </Sheet>
    </div>
  );
}

/** Every picture with what it shows and where it is used. The rep's choice always wins, except that food and products are never printed. */
export function PictureList({ proposal: p, used: printed, commit = alone, onAdded }: { proposal: Proposal; /** From the finished PDF, where there is one. */ used: Used | null; commit?: Commit; onAdded?: (list: Asset[]) => void }) {
  const AI = useAI().name;
  const list = usePictures(p.id);
  const used = printed ?? usedIn(p, list);
  const engine = useEngine();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [at, setAt] = useState<ID | null>(null);
  const [busy, setBusy] = useState(false);
  const fresh = list.filter((a) => !a.seen).length;

  const look = async () => {
    setBusy(true);
    try {
      await lookAtNew(p.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : `${AI} couldn’t look at the pictures. Try again.`, "error");
    } finally {
      setBusy(false);
    }
  };
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const added: Asset[] = [];
      for (const f of Array.from(files).slice(0, 12)) added.push(await addPicture(p.id, f));
      if (engine.ready) await lookAtNew(p.id);
      onAdded?.(((await db().assets.bulkGet(added.map((a) => a.id))) as (Asset | undefined)[]).filter((a): a is Asset => !!a));
    } catch (e) {
      toast(e instanceof Error ? e.message : "The picture couldn’t be added.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-[13px] leading-snug text-ink2">{AI} uses the pictures that prove a point. Food, products and stock pictures are never printed.</p>
      {fresh > 0 && (
        <Callout tone="info">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {fresh === 1 ? "One picture hasn’t been looked at yet." : `${fresh} pictures haven’t been looked at yet.`}
            <button className="btn-secondary btn-sm" disabled={busy || !engine.ready} onClick={() => void look()}>
              {busy && <Spinner size={13} />} Look at {fresh === 1 ? "it" : "them"} now
            </button>
          </span>
        </Callout>
      )}
      <ul className="space-y-2">
        {list.map((a, i) => (
          <Picture key={a.id} p={p} asset={a} name={`Picture ${i + 1}`} used={used} open={at === a.id} onToggle={() => setAt(at === a.id ? null : a.id)} commit={commit} />
        ))}
      </ul>
      <button className="btn-secondary w-full" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Spinner size={15} /> : <ImagePlus size={16} />} Add pictures
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Picture files"
        onChange={(e) => {
          void add(e.target.files).finally(() => (input.current ? (input.current.value = "") : undefined));
        }}
      />
    </div>
  );
}

const SUBJECTS = Object.entries(SUBJECT_LABEL).map(([value, label]) => ({ value: value as PictureSubject, label }));

function Picture({ p, asset: a, name, used, open, onToggle, commit }: { p: Proposal; asset: Asset; name: string; used: Used | null; open: boolean; onToggle: () => void; commit: Commit }) {
  const AI = useAI().name;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState("");
  const [asked, setAsked] = useState(false);
  const state = stateOf(p, a, used);
  const mark = markOn(p, a.id);
  const no = whyNot(p, a);
  const never = !!no && no !== "you left it out" && no !== "you asked for no photos";
  const placed = p.story?.blocks.some((b) => b.kind === "photo" && b.assetId === a.id);
  const cover = p.document.options.show?.pictures?.cover === a.id || p.document.coverImageAssetId === a.id;
  const findings = findingsOf(p);

  const run = async (what: () => Promise<Proposal>, done?: string) => {
    setBusy(true);
    try {
      await commit(what);
      if (done) toast(done, "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn’t work. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };
  const ring = (x: number, y: number, r = mark?.r ?? 0.12) => run(() => markPicture(p.id, a.id, name, { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)), r: Math.min(0.45, Math.max(0.04, r)) }));

  return (
    <li className={clsx("overflow-hidden rounded-xl border transition-colors", open ? "border-white/20 bg-surface2/50" : "hairline")}>
      <button className="flex w-full items-center gap-3 p-2.5 text-left" aria-expanded={open} onClick={onToggle}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.dataUrl} alt="" className={clsx("h-14 w-[72px] shrink-0 rounded-lg object-cover", (never || no) && "opacity-45")} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[14px] font-semibold">{name}</span>
            <Badge tone={state.tone}>{state.text}</Badge>
          </span>
          <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug text-ink2">{captionOf(a) || a.name}</span>
        </span>
        <ChevronDown size={16} className={clsx("shrink-0 text-ink3 transition-transform", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <div className="space-y-3 px-3 pb-3">
          <button
            type="button"
            aria-label={`Circle a spot in ${name.toLowerCase()}`}
            disabled={busy || !!no}
            className="relative block w-full overflow-hidden rounded-lg bg-black/40"
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              // With the keyboard there is no spot, so the ring starts in the middle.
              void (e.detail === 0 ? ring(0.5, 0.5) : ring((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height));
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.dataUrl} alt={captionOf(a) || a.name} className="block w-full" />
            {mark && <span aria-hidden className="pointer-events-none absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-red shadow-[0_0_0_1.5px_rgba(255,255,255,.85)]" style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%`, width: `${mark.r * 200}%` }} />}
          </button>
          {!no &&
            (mark ? (
              <div className="text-[12.5px] text-ink2">
                <p>Tap another spot to move the ring.</p>
                <div className="-ml-2 mt-1 flex gap-1">
                  <button className="btn-ghost btn-sm" disabled={busy} onClick={() => void ring(mark.x, mark.y, mark.r * 0.8)}>
                    Smaller
                  </button>
                  <button className="btn-ghost btn-sm" disabled={busy} onClick={() => void ring(mark.x, mark.y, mark.r * 1.25)}>
                    Larger
                  </button>
                  <button className="btn-ghost btn-sm" disabled={busy} onClick={() => void run(() => markPicture(p.id, a.id, name, null))}>
                    Remove ring
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[12.5px] text-ink2">Tap the spot that matters to circle it.</p>
            ))}

          {never ? (
            <Callout tone="warn">This picture {no}, so it stays out of customer documents. If that’s wrong, correct what it shows below.</Callout>
          ) : (
            <div className="flex flex-wrap gap-2">
              {no === "you left it out" ? (
                <button className="btn-secondary btn-sm" disabled={busy} onClick={() => void run(() => choosePicture(p.id, a.id, name, "auto"), `${AI} may use it again.`)}>
                  Allow it again
                </button>
              ) : (
                <>
                  {!placed && !cover && !no && (
                    <button className="btn-primary btn-sm" disabled={busy} onClick={() => void run(() => placePicture(p.id, a, name, finding), "It’s in the document.")}>
                      Use it
                    </button>
                  )}
                  {!isPlan(a) && !cover && !no && (
                    <button className="btn-secondary btn-sm" disabled={busy} onClick={() => void run(() => choosePicture(p.id, a.id, name, "cover"), "It’s on the cover.")}>
                      Put on the cover
                    </button>
                  )}
                  <button className="btn-secondary btn-sm" disabled={busy} onClick={() => void run(() => choosePicture(p.id, a.id, name, "out"), "It stays out of the document.")}>
                    Leave out
                  </button>
                </>
              )}
            </div>
          )}

          {!no && findings.length > 0 && (
            <div className="flex items-end gap-2">
              <Select className="min-w-0 flex-1" label="Show it next to" value={finding} onChange={setFinding} options={[{ value: "", label: "Where it fits best" }, ...findings.map((f) => ({ value: f, label: f }))]} />
              {placed && (
                <button className="btn-secondary !py-2.5 text-[13px]" disabled={busy} onClick={() => void run(() => placePicture(p.id, a, name, finding), "Moved.")}>
                  Move it
                </button>
              )}
            </div>
          )}
          <label className="block">
            <span className="field-label">Caption</span>
            <input key={captionOf(a)} className="input" defaultValue={captionOf(a)} placeholder="What the customer should notice" onBlur={(e) => e.target.value.trim() !== captionOf(a) && void run(() => describePicture(p.id, a, { caption: e.target.value }), "Caption saved.")} />
          </label>
          <Select label="What it shows" value={a.seen?.subject ?? "other"} onChange={(v) => void run(() => describePicture(p.id, a, { subject: v }))} options={SUBJECTS} />
          {asked ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-[12.5px] text-ink2">
              <span className="mr-auto">Delete it from this device?</span>
              <button className="btn-ghost btn-sm" onClick={() => setAsked(false)}>
                Keep it
              </button>
              <button className="btn-secondary btn-sm text-red" disabled={busy} onClick={() => void run(() => deletePicture(p.id, a.id), "Deleted.")}>
                Delete
              </button>
            </div>
          ) : (
            <button className="btn-ghost btn-sm -ml-2 text-ink3" onClick={() => setAsked(true)}>
              Delete picture
            </button>
          )}
        </div>
      </Collapse>
    </li>
  );
}
