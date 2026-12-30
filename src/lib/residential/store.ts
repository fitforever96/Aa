"use client";

import Dexie, { type Table } from "dexie";
import type { Kind, Saved } from "./engine.ts";

/**
 * Residential keeps everything in a database of its own: its jobs, its Claude key and its two documents.
 * Commercial never opens it, its backups don't contain it, and nothing of Commercial is read here.
 */
export interface Turn {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  /** What was asked for, on a request. */
  target?: Kind | "auto";
  /** What the reply is, and who wrote it. */
  kind?: Kind;
  question?: boolean;
  model?: string;
  /** To be looked at before it is used. */
  warnings?: string[];
  /** Why it did not pass. Such a reply is shown, but it never became part of the job. */
  held?: string[];
  /** What Claude repaired before it passed. */
  repaired?: string[];
}
export interface Job {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** The guided example, with its made-up case. */
  example?: boolean;
  state: Partial<Saved>;
  turns: Turn[];
}
export interface Access {
  key: string;
  model: string;
  /** When Claude last accepted the key for this model. */
  checkedAt: string;
}
export interface StoredFile {
  name: string;
  bytes: ArrayBuffer;
}

class ResidentialDB extends Dexie {
  jobs!: Table<Job, string>;
  kv!: Table<{ key: string; value: unknown }, string>;
  constructor(name = "orkin-residential") {
    super(name);
    this.version(1).stores({ jobs: "id, updatedAt", kv: "key" });
  }
}
let db: ResidentialDB | null = null;
export const residentialDb = () => (db ??= new ResidentialDB());
/** For tests. */
export const useDatabase = (name: string) => (db = new ResidentialDB(name));

export const DEFAULT_MODEL = "claude-sonnet-5-6";

const read = async <T>(key: string) => (await residentialDb().kv.get(key))?.value as T | undefined;
export const getAccess = () => read<Access>("access");
export const setAccess = (value: Access | null) => (value ? residentialDb().kv.put({ key: "access", value }) : residentialDb().kv.delete("access"));
export const getFiles = () => read<StoredFile[]>("documents");
export const setFiles = (value: StoredFile[] | null) => (value ? residentialDb().kv.put({ key: "documents", value }) : residentialDb().kv.delete("documents"));

export const listJobs = () => residentialDb().jobs.orderBy("updatedAt").reverse().toArray();
export const getJob = (id: string) => residentialDb().jobs.get(id);
export const deleteJob = (id: string) => residentialDb().jobs.delete(id);

const now = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();
export const turn = (t: Omit<Turn, "id" | "at">): Turn => ({ id: newId(), at: now(), ...t });

/** The first words of the intake, without the command in front of them. */
export const titleOf = (text: string) => {
  const t = text.replace(/^\s*(?:(?:new|bms|work order|forms?)\b[\s:;,.!–—-]*)+/i, "").replace(/\s+/g, " ").trim() || text.trim();
  return t.length > 72 ? `${t.slice(0, 70).trimEnd()}…` : t;
};
export const newJob = (text: string, extra: Partial<Job> = {}): Job => ({ id: newId(), title: titleOf(text), createdAt: now(), updatedAt: now(), state: {}, turns: [], ...extra });

/** Changes a job as it is stored now. False when it was deleted in the meantime. */
export async function change(id: string, edit: (j: Job) => void): Promise<boolean> {
  return residentialDb().transaction("rw", residentialDb().jobs, async () => {
    const j = await residentialDb().jobs.get(id);
    if (!j) return false;
    edit(j);
    j.updatedAt = now();
    await residentialDb().jobs.put(j);
    return true;
  });
}

/** Removes the key, both documents and every job from this device. */
export const clearAll = () => Promise.all([residentialDb().jobs.clear(), residentialDb().kv.clear()]);
