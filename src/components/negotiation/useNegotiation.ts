"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SheetState } from "@/components/profit/useSheet";
import { aiCall, useEngine, useSettings, useAI } from "@/lib/client";
import { fault, providerLabel, type Fault, asFault } from "@/lib/ai/meta";
import { stopRefresh } from "@/lib/composer/refresh";
import { applyPath, previewPath, type Preview } from "@/lib/negotiation/apply";
import { isMoney, priceText, pricesOf, type Move, type Reading } from "@/lib/negotiation/moves";
import { compare, firstChanges, NO_PLAN, type Comparison, type Path, type PathId } from "@/lib/negotiation/options";
import { readHere, readRequest, writeReplies, type Asker } from "@/lib/negotiation/read";
import { draftReply, fillPrice, optionTerms, replyProblems } from "@/lib/negotiation/reply";
import { loadTalk, newTalk, saveTalk, type Talk } from "@/lib/negotiation/store";
import { applyPct } from "@/lib/engine/money";
import { db, restoreVersion } from "@/lib/db";
import { nowISO, uid } from "@/lib/ids";
import { commercialKey, hashOf } from "@/lib/quote/key";
import { leakIn } from "@/lib/quote/match";
import type { Proposal } from "@/lib/types";

/** What the assistant opens with: the customer's words, or a change that is already known. */
export interface Start {
  message?: string;
  source?: Asker;
  moves?: Move[];
}
export interface ReplyView {
  text: string;
  by: "claude" | "app" | "you";
  model?: string;
  problems: string[];
  /** The option changed after the rep edited this wording. */
  outdated: boolean;
  /** Claude's wording couldn't be used. */
  why?: string;
}

const sign = (x: Path, asked: string) => hashOf([optionTerms(x), asked]);
export const pathOf = (c: Comparison, id: PathId): Path | null => (id === "keep" ? c.keep : id === "accept" ? c.accept : c.counter);

/** A discount or price the rep typed. It needs no reading. */
export function typedMove(p: Proposal, off: Talk["off"]): { move: Move; asked: string } | null {
  const all = pricesOf(p);
  const c = all.find((x) => x.id === off.chargeId) ?? (all.length === 1 ? all[0] : undefined);
  const what = all.length > 1 && c ? ` for ${c.label}` : "";
  if (off.by === "pct") {
    if (!off.pct) return null;
    const base = { id: uid("move"), words: "" };
    return { move: c && all.length > 1 ? { ...base, programId: c.programId, kind: "price", chargeId: c.id, cents: Math.max(0, c.cents - applyPct(c.cents, off.pct)), note: `${off.pct}% off ${priceText(c)}.` } : { ...base, programId: null, kind: "discount", pct: off.pct }, asked: `They would like ${off.pct}% off the price${what}.` };
  }
  return c && off.cents != null && off.cents !== c.cents ? { move: { id: uid("move"), words: "", programId: c.programId, kind: "price", chargeId: c.id, cents: off.cents }, asked: `They would like a price of ${priceText({ ...c, cents: off.cents })}${what}.` } : null;
}

export function useNegotiation(p: Proposal, sheet: SheetState, start: Start | undefined, onStored?: (p: Proposal) => void, /** Shows what the request does first, until the rep picks an answer. */ askedFirst = false) {
  const AI = useAI().name;
  const settings = useSettings();
  const engine = useEngine();
  const [talk, setTalk] = useState<Talk | null>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<Fault | null>(null);
  const [writing, setWriting] = useState<PathId[]>([]);
  const [replyFault, setReplyFault] = useState<Fault | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [readings, setReadings] = useState(0);
  const key = useMemo(() => commercialKey(p), [p]);

  const update = useCallback((change: (t: Talk) => void) => {
    setTalk((t) => {
      if (!t) return t;
      const next = structuredClone(t);
      change(next);
      return next;
    });
  }, []);

  // ── Open where the rep left off, or with what was tapped ──
  const autoRun = useRef(false);
  const first = useRef(start);
  useEffect(() => {
    let gone = false;
    void loadTalk(p.id).then((saved) => {
      if (gone) return;
      const s = first.current;
      if (s?.moves?.length) return setTalk({ ...newTalk(), way: "change", message: s.message ?? "", asked: s.message ?? "", source: "rep", key: commercialKey(p), reading: { ask: s.message ?? "", moves: s.moves, samePrice: true, question: null, notes: [] } });
      const words = s?.message?.trim();
      if (words && (saved?.asked !== words || saved.key !== commercialKey(p))) {
        autoRun.current = true;
        return setTalk({ ...newTalk(), way: s?.source === "rep" ? "change" : "message", message: words });
      }
      const k = commercialKey(p);
      // An applied change that the quote has moved on from is finished business.
      setTalk(saved && !(saved.applied && saved.applied.key !== k && saved.key !== k) ? saved : newTalk());
    });
    return () => {
      gone = true;
    };
    // Only when the screen opens. Later changes to the quote show as a notice, never as a reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id]);
  useEffect(() => {
    if (talk) void saveTalk(p.id, talk).catch(() => setNotice("This device couldn’t save the comparison. It is gone when you close it."));
  }, [talk, p.id]);

  // ── Reading the request ──
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  const settle = useCallback(
    (r: Reading, asked: string, source: Asker, by: string) => {
      setReadings((n) => n + 1);
      update((t) => {
        Object.assign(t, { reading: r, asked, source, by, key, plan: NO_PLAN, chosen: null, replies: {}, applied: null });
      });
    },
    [key, update],
  );

  const read = async (opts: { local?: boolean; text?: string } = {}) => {
    if (!talk || reading) return;
    setNotice(null);
    setPreview(null);
    if (talk.way === "discount" && !opts.text) {
      const typed = typedMove(p, talk.off);
      if (typed) settle({ ask: typed.asked, moves: [typed.move], samePrice: false, question: null, notes: [] }, typed.asked, "rep", "");
      return;
    }
    const text = (opts.text ?? talk.message).trim();
    const source: Asker = talk.way === "change" ? "rep" : "customer";
    if (!text) return;
    if (opts.local) {
      setProblem(null);
      return settle(readHere(p, text), text, source, "this device");
    }
    if (engine.blocked) return setProblem(fault(engine.blocked, "", null, engine.ai.id));
    const stop = new AbortController();
    ctrl.current = stop;
    setReading(true);
    setProblem(null);
    try {
      const r = await readRequest(aiCall, p, text, source, settings, stop.signal);
      if (!stop.signal.aborted) settle(r.reading, text, source, r.meta ? providerLabel(r.meta) : AI);
    } catch (e) {
      if (!stop.signal.aborted) setProblem(asFault(e));
    } finally {
      if (ctrl.current === stop) {
        ctrl.current = null;
        setReading(false);
      }
    }
  };
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    if (!autoRun.current || !talk || !engine.known || !settings) return;
    autoRun.current = false;
    void latest.current();
  }, [talk, engine.known, settings]);
  // A request the connection dropped goes out again by itself, once, when Claude is back.
  const resent = useRef(false);
  useEffect(() => {
    if (!problem || !["network", "offline"].includes(problem.kind) || engine.link !== "up" || resent.current) return;
    resent.current = true;
    const t = setTimeout(() => void latest.current(), 1200);
    return () => clearTimeout(t);
  }, [problem, engine.link]);

  // ── Comparing ──
  const done = !!talk?.applied && talk.applied.key === key;
  const stale = !!talk?.reading && !done && talk.key !== key;
  const r = talk?.reading ?? null;
  const live = !!r && !done && !stale && !r.question && r.moves.length > 0;
  const comparison = useMemo(() => (live && sheet.ready ? compare({ proposal: p, costs: sheet.costs, items: sheet.items, moves: r!.moves, samePrice: r!.samePrice, plan: talk!.plan }) : null), [live, sheet.ready, sheet.costs, sheet.items, p, r, talk?.plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen: PathId = comparison ? (talk?.chosen && pathOf(comparison, talk.chosen) ? talk.chosen : askedFirst && comparison.accept.moves.length ? "accept" : comparison.counter ? "counter" : "keep") : "keep";

  // ── Replies ──
  const asked = talk?.asked ?? "";
  const signs = useMemo(() => (comparison ? Object.fromEntries((["keep", "accept", "counter"] as const).flatMap((id) => (pathOf(comparison, id) ? [[id, sign(pathOf(comparison, id)!, asked)]] : []))) : {}) as Partial<Record<PathId, string>>, [comparison, asked]);
  const inFlight = useRef(new Set<string>());
  const failed = useRef({ key: "", times: 0 });
  const need = (Object.keys(signs) as PathId[]).filter((id) => {
    const have = talk?.replies[id];
    return !inFlight.current.has(signs[id]!) && (!have || (have.by === "claude" && have.for !== signs[id]));
  });
  const needKey = need.map((id) => `${id}:${signs[id]}`).join("|");

  const write = async (ids: PathId[], wish = "") => {
    if (!comparison || !ids.length) return;
    if (engine.blocked) return setReplyFault(fault(engine.blocked, "", null, engine.ai.id));
    const now = signs;
    ids.forEach((id) => inFlight.current.add(now[id]!));
    setWriting((w) => [...new Set([...w, ...ids])]);
    setReplyFault(null);
    try {
      const got = await writeReplies(aiCall, p, comparison, asked, talk!.source, settings, { only: ids, wish });
      update((t) => {
        for (const id of ids) {
          const x = got.replies[id];
          // Wording the rep typed while Claude was writing is never replaced.
          if (t.asked === asked && (t.replies[id]?.by !== "you" || wish)) t.replies[id] = { text: x?.text ?? "", why: x?.why, by: "claude", for: now[id]!, model: got.meta ? providerLabel(got.meta) : AI };
        }
      });
      failed.current = { key: "", times: 0 };
    } catch (e) {
      failed.current = { key: needKey, times: failed.current.key === needKey ? failed.current.times + 1 : 1 };
      setReplyFault(asFault(e));
    } finally {
      ids.forEach((id) => inFlight.current.delete(now[id]!));
      setWriting((w) => w.filter((id) => !ids.includes(id)));
    }
  };
  const writer = useRef(write);
  writer.current = write;
  const hasAny = Object.keys(talk?.replies ?? {}).length > 0;
  useEffect(() => {
    if (!needKey || engine.blocked || !settings) return;
    // After a failure only a dropped connection is tried again by itself, when Claude is back, and only twice.
    const f = failed.current;
    if (f.key === needKey && (engine.link !== "up" || f.times > 2 || !["network", "offline"].includes(replyFault?.kind ?? ""))) return;
    // A number being typed changes the option several times; the reply waits until it settles.
    const t = setTimeout(() => void writer.current(needKey.split("|").map((x) => x.split(":")[0] as PathId)), hasAny ? 900 : 50);
    return () => clearTimeout(t);
  }, [needKey, engine.blocked, engine.link, settings, hasAny]); // eslint-disable-line react-hooks/exhaustive-deps

  const saved = talk?.replies[chosen];
  const reply = useMemo((): ReplyView | null => {
    const x = comparison && pathOf(comparison, chosen);
    if (!comparison || !x || !saved) return null;
    if (saved.by === "claude" && saved.for !== signs[chosen]) return null;
    const text = saved.by === "app" ? draftReply(comparison, chosen) : saved.by === "claude" ? fillPrice(saved.text, x) : saved.text;
    return { text, by: saved.by, model: saved.model, why: saved.text || saved.by === "app" ? undefined : saved.why, problems: text ? replyProblems(text, x, comparison.keep, asked) : [], outdated: saved.by === "you" && saved.for !== signs[chosen] };
  }, [comparison, chosen, saved, signs, asked]);

  // ── Applying ──
  const review = async () => {
    const x = comparison && pathOf(comparison, chosen);
    if (!x || !x.moves.length) return;
    setNotice(null);
    setSaving(true);
    try {
      const v = await previewPath(p, x.moves);
      if (commercialKey(v.before) !== key) {
        // Another screen saved a different deal. Nothing is applied on top of it unseen.
        onStored?.(v.before);
        return setNotice("This proposal was changed on another screen. Compare the options again before you apply anything.");
      }
      setPreview(v);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "The change couldn’t be prepared.");
    } finally {
      setSaving(false);
    }
  };
  // The initial service follows the regular price or keeps its amount. The preview shows whichever is chosen.
  const latestReview = useRef(review);
  latestReview.current = review;
  const keepFirst = !!talk?.plan.keepFirst;
  const shownFirst = useRef(keepFirst);
  useEffect(() => {
    if (shownFirst.current === keepFirst) return;
    shownFirst.current = keepFirst;
    if (preview) void latestReview.current();
  }, [keepFirst, preview]);
  const picked = comparison && pathOf(comparison, chosen);
  const linked = useMemo(() => (picked?.moves.length ? firstChanges(p, picked.moves, sheet.items) : []), [p, picked, sheet.items]);
  const apply = async (): Promise<boolean> => {
    const x = comparison && pathOf(comparison, chosen);
    if (!x || !preview || saving) return false;
    setSaving(true);
    try {
      const next = await applyPath(p, x.moves, preview.before.updatedAt);
      update((t) => {
        t.applied = { path: chosen, key: commercialKey(next.proposal), version: next.proposal.quote?.version ?? 1, beforeVersionId: next.turn.beforeVersionId!, at: nowISO(), reply: reply?.text ?? "", removed: preview.removed };
      });
      setPreview(null);
      onStored?.(next.proposal);
      return true;
    } catch (e) {
      setPreview(null);
      setNotice(e instanceof Error ? e.message : "The change wasn’t applied.");
      return false;
    } finally {
      setSaving(false);
    }
  };
  const undo = async () => {
    if (!talk?.applied) return;
    stopRefresh(p.id);
    const back = await restoreVersion(talk.applied.beforeVersionId, db(), { keepMaps: true });
    update((t) => void (t.applied = null));
    onStored?.(back);
  };

  return {
    talk,
    engine,
    key,
    update,
    read,
    reading,
    /** Goes up each time a request was read. */
    readings,
    stop: () => {
      ctrl.current?.abort();
      ctrl.current = null;
      setReading(false);
    },
    problem,
    clearProblem: () => setProblem(null),
    /** Words that would go to Claude and must not: the rep's own costs or margins. */
    leak: talk?.way === "change" ? leakIn(p, talk.message) : null,
    done,
    stale,
    question: live ? null : stale || done ? null : (r?.question ?? null),
    comparison,
    chosen,
    choose: (id: PathId) => update((t) => void (t.chosen = id)),
    reply,
    writing: writing.includes(chosen) || (!!comparison && !reply && !replyFault && !engine.blocked),
    replyFault,
    write: (wish?: string) => write([chosen], wish),
    standard: () => update((t) => void (t.replies[chosen] = { text: "", by: "app", for: signs[chosen] ?? "" })),
    edit: (text: string) => update((t) => void (t.replies[chosen] = { text, by: "you", for: signs[chosen] ?? "" })),
    preview,
    /** What the change does to an initial service that is a multiple of the regular price. */
    linked,
    keepFirst,
    setKeepFirst: (on: boolean) => update((t) => void (t.plan = { ...t.plan, keepFirst: on })),
    review,
    leaveReview: () => setPreview(null),
    apply,
    undo,
    saving,
    notice,
    money: !!r?.moves.some(isMoney),
  };
}
export type Negotiation = ReturnType<typeof useNegotiation>;
