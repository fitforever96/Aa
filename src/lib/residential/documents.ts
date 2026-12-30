"use client";

import { unzipSync } from "fflate";
import { withBase } from "../base";
import { decryptPack, type EncryptedPack } from "../privatePack";
import type { Pair } from "./engine.ts";
import { loadPair } from "./sources.ts";
import { getFiles, setFiles, type StoredFile } from "./store.ts";

/**
 * The Master and the Builder come with the app, encrypted, because the app itself is public. The access code opens
 * them once on a device. From then on they load by themselves, and both files are verified byte for byte every time.
 */
const PACK = "/residential.enc.json";
/** What is inside. scripts/residential-pack.ts makes it. */
export type Packed = { format: "residential-documents"; files: { name: string; data: string }[] };

let pair: Promise<Pair | null> | null = null;
const asFiles = (files: StoredFile[]) => files.map((f) => new File([f.bytes], f.name));

/** Both documents, or null when this device doesn't have them yet. */
export const openDocuments = (): Promise<Pair | null> =>
  (pair ??= getFiles()
    .then((files) => (files?.length ? loadPair(asFiles(files)) : null))
    .catch(async () => {
      // A newer version of the app brings newer documents. The old ones don't match any more and are asked for again.
      await setFiles(null);
      return null;
    }));

async function keep(files: StoredFile[]): Promise<Pair> {
  const loaded = await loadPair(asFiles(files));
  await setFiles(files);
  pair = Promise.resolve(loaded);
  return loaded;
}
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

export const packHere = () => fetch(withBase(PACK), { method: "HEAD", cache: "no-store" }).then((r) => r.ok, () => false);

/** Opens the encrypted documents with the access code and keeps them on this device. */
export async function unlockDocuments(code: string): Promise<Pair> {
  const res = await fetch(withBase(PACK), { cache: "no-store" }).catch(() => null);
  if (!res?.ok) throw new Error("The documents couldn’t be downloaded. Check your connection and try again.");
  const packed = (await decryptPack((await res.json()) as EncryptedPack, code)) as Packed;
  return keep(packed.files.map((f) => ({ name: f.name, bytes: unb64(f.data) })));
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
