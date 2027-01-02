"use client";

import type { AIMeta } from "../ai/meta";
import type { TalkAnswer } from "../ai/tasks/talk";
import { aiCall } from "../client";
import type { PreparedAttachment } from "../composer/run";
import { db } from "../db";
import { nowISO, uid } from "../ids";
import { smaller } from "../images";
import { talkFilesKey, talkKey } from "../private";
import type { ID } from "../types";
import { planQuestion, usesMemory, type Selection, type Specialist } from "./specialists";
export type { Specialist } from "./specialists";

/** Pest Intelligence: conversations are kept on this device, like everything else, and go along in a backup. */
export interface TalkTurn {
  id: ID;
  role: "user" | "assistant";
  text: string;
  at: string;
  /** Freeze the intent and privacy boundary at submit, including on Retry. */
  specialist?: Selection;
  skills?: Specialist[];
  /** The files themselves are kept apart, so the list of conversations stays small. */
  attachments?: { name: string; kind: PreparedAttachment["kind"]; thumb?: string }[];
  /** One or two sentences a proposal could start from. */
  note?: string;
  sources?: { title: string; url: string }[];
  /** Whether the web was searched for this answer. */
  searched?: boolean;
  source?: AIMeta;
}
export interface Talk {
  id: ID;
  title: string;
  updatedAt: string;
  turns: TalkTurn[];
  /** The proposal the rep linked it to. Only this device knows it: it is never part of a request. */
  proposalId?: ID;
}

/** Pictures of the last questions go along again, so "and the second one?" can be answered. */
const LOOK_BACK = 2;
/** An odd number, so what is sent starts with a question. */
const REMEMBER = 29;

export const getTalk = async (id: ID) => (await db().meta.get(talkKey(id)))?.value as Talk | undefined;
export const listTalks = async () => (await db().meta.where("key").startsWith(talkKey("")).toArray()).map((r) => r.value as Talk).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
const save = (t: Talk) => db().meta.put({ key: talkKey(t.id), value: { ...t, updatedAt: nowISO() } });
const filesOf = async (turnId: ID) => ((await db().meta.get(talkFilesKey(turnId)))?.value as PreparedAttachment[] | undefined) ?? [];
export const deleteTalk = (t: Talk) => db().meta.bulkDelete([talkKey(t.id), ...t.turns.map((x) => talkFilesKey(x.id))]);

export const today = () => new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

/** A question is saved before anything is sent, so a failure or a closed app never loses it. */
export async function addQuestion(talk: Talk | null, text: string, files: PreparedAttachment[], proposalId?: ID | null, specialist?: Selection): Promise<Talk> {
  const attachments = await Promise.all(files.map(async (f) => ({ name: f.name, kind: f.kind, ...(f.preview ? { thumb: await smaller(f.preview, 240, 0.7).catch(() => undefined) } : {}) })));
  const skills = specialist === "auto" ? planQuestion(text, talk?.turns, files.some((f) => f.kind === "image")) : undefined;
  const turn: TalkTurn = { id: uid("say"), role: "user", text, at: nowISO(), ...(specialist ? { specialist } : {}), ...(skills ? { skills } : {}), ...(attachments.length ? { attachments } : {}) };
  const next: Talk = talk ? { ...talk, turns: [...talk.turns, turn] } : { id: uid("talk"), title: text.replace(/\s+/g, " ").slice(0, 90), updatedAt: nowISO(), turns: [turn], ...(proposalId ? { proposalId } : {}) };
  if (files.length) await db().meta.put({ key: talkFilesKey(turn.id), value: files.map(({ preview: _, ...f }) => f) });
  await save(next);
  return next;
}

/** Links a conversation that had no proposal yet. */
export async function linkTalk(id: ID, proposalId: ID) {
  const t = await getTalk(id);
  if (t) await db().meta.put({ key: talkKey(id), value: { ...t, proposalId } });
}

/** Takes back a question without an answer, for the box to be edited. */
export async function takeBack(id: ID): Promise<{ text: string; files: PreparedAttachment[]; specialist?: Selection } | null> {
  const talk = await getTalk(id);
  const last = talk?.turns.at(-1);
  if (!talk || last?.role !== "user") return null;
  const files = (await filesOf(last.id)).map((f) => (f.kind === "image" ? { ...f, preview: `data:${f.mediaType};base64,${f.data}` } : f));
  await db().meta.delete(talkFilesKey(last.id));
  if (talk.turns.length === 1) await deleteTalk(talk);
  else await save({ ...talk, turns: talk.turns.slice(0, -1) });
  return { text: last.text, files, ...(last.specialist ? { specialist: last.specialist } : {}) };
}

/** What is sent: the conversation, with the pictures of the last questions and only the names of older ones. */
export async function toSend(turns: TalkTurn[]) {
  // A consultation can review an earlier draft. Its question, attachments and reply
  // must never become context for a later web-enabled request.
  const reviewing = turns.at(-1)?.role === "user" && usesMemory(turns.at(-1));
  const eligible = reviewing ? turns : turns.filter((t, i) =>
    !usesMemory(t) && !(t.role === "assistant" && usesMemory(turns[i - 1])),
  );
  // An answer that came without words would make every later question in this chat fail.
  const recent = eligible.filter((t) => t.text.trim()).slice(-REMEMBER);
  const pictured = recent.filter((t) => t.attachments?.length).slice(-LOOK_BACK);
  return Promise.all(
    recent.map(async (t) => {
      const attachments = pictured.includes(t) ? await filesOf(t.id) : [];
      const gone = t.attachments?.length && !attachments.length ? `\n[Attached then, not shown again: ${t.attachments.map((a) => a.name).join(", ")}]` : "";
      return { role: t.role, text: t.text + gone, attachments };
    }),
  );
}

/** Asks the chosen AI for the answer to the last question, and saves it. False when the conversation is gone. */
export async function answerLast(id: ID, signal: AbortSignal, onStep: (search: string | null) => void): Promise<boolean> {
  const settings = await db().settings.get("settings");
  const talk = await getTalk(id);
  const question = talk?.turns.at(-1);
  signal.throwIfAborted();
  if (!talk || question?.role !== "user") return false;
  const choice = question.specialist === "auto"
    ? { specialist: question.specialist, skills: question.skills ?? [] }
    : question.specialist ? { specialist: question.specialist } : {};
  const web = !usesMemory(question) && settings?.ai.researchEnabled !== false;
  const { data, meta } = await aiCall<TalkAnswer>("/api/ai/talk", { turns: await toSend(talk.turns), web, today: today(), ...choice }, settings, signal, onStep);
  // A late response must not get attached to a replacement question or another mode.
  const now = await getTalk(id);
  signal.throwIfAborted();
  if (!now || now.turns.at(-1)?.id !== question.id) return false;
  await save({ ...now, turns: [...now.turns, { id: uid("say"), role: "assistant", text: data.text, at: nowISO(), ...choice, ...(data.note ? { note: data.note } : {}), sources: data.sources, searched: data.searches > 0, ...(meta ? { source: meta } : {}) }] });
  return true;
}
