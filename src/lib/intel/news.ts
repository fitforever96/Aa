"use client";

import type { AIMeta } from "../ai/meta";
import type { UpdateItem } from "../ai/tasks/updates";
import { aiCall } from "../client";
import { db } from "../db";
import { nowISO } from "../ids";
import { today } from "./talks";

/** The last Industry Updates that were fetched. They are only fetched when the rep asks for them. */
export interface News {
  at: string;
  items: UpdateItem[];
  source?: AIMeta;
}
const KEY = "intel:news";

export const savedNews = async () => ((await db().meta.get(KEY))?.value as News | undefined) ?? null;

/** Fetches them again. Nothing found leaves the last ones in place. */
export async function fetchNews(signal: AbortSignal, onStep: (search: string | null) => void): Promise<number> {
  const settings = await db().settings.get("settings");
  const { data, meta } = await aiCall<{ items: UpdateItem[] }>("/api/ai/updates", { today: today(), region: settings?.profile.branch.slice(0, 80) ?? "" }, settings, signal, onStep);
  if (data.items.length) await db().meta.put({ key: KEY, value: { at: nowISO(), items: data.items, ...(meta ? { source: meta } : {}) } satisfies News });
  return data.items.length;
}
