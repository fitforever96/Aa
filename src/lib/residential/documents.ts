"use client";

import { unzipSync } from "fflate";
import type { Pair } from "./engine.ts";
import { loadPair } from "./sources.ts";
import { getFiles, setFiles, type StoredFile } from "./store.ts";

/**
 * The Master and the Builder are private, and the app is public, so they never come with it. They are chosen once on a
 * device and stay there. From then on they load by themselves, and both files are verified byte for byte every time.
 */
let pair: Promise<Pair | null> | null = null;
const asFiles = (files: StoredFile[]) => files.map((f) => new File([f.bytes], f.name));

/** Both documents, or null when this device doesn't have them yet. */
export const openDocuments = (): Promise<Pair | null> =>
  (pair ??= getFiles()
    .then((files) => (files?.length ? loadPair(asFiles(files)) : null))
    // They don't belong to this version of the app: it asks for them again, and the new ones take their place.
    .catch(() => null));

async function keep(files: StoredFile[]): Promise<Pair> {
  const loaded = await loadPair(asFiles(files));
  await setFiles(files);
  pair = Promise.resolve(loaded);
  return loaded;
}

/** The two original Word files, or the ZIP they came in, chosen on this device. */
export async function addDocuments(files: File[]): Promise<Pair> {
  const found: StoredFile[] = [];
  for (const f of files) {
    if (!/\.zip$/i.test(f.name)) {
      found.push({ name: f.name, bytes: await f.arrayBuffer() });
      continue;
    }
    if (f.size > 5 * 1024 * 1024) throw new Error("This ZIP is too large to be the one with the two documents.");
    const inside = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (e) => /(?:^|\/)[^/.][^/]*\.docx$/i.test(e.name) && e.originalSize <= 1024 * 1024 });
    for (const [name, bytes] of Object.entries(inside)) found.push({ name: name.split("/").at(-1)!, bytes: bytes.slice().buffer });
  }
  return keep(found);
}

export async function forgetDocuments() {
  pair = Promise.resolve(null);
  await setFiles(null);
}

/** "Version 1.9, December 4, 2026", as the Master says it itself. */
export function versionOf(p: Pair): string {
  const m = p.master.match(/^Version ([\d.]+) \| Revised (\d{4})-(\d\d)-(\d\d)$/m);
  if (!m) return "";
  return `Version ${m[1]}, ${new Date(Number(m[2]), Number(m[3]) - 1, Number(m[4])).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
}
