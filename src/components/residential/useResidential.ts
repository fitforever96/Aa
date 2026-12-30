"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useOnline } from "@/lib/client";
import { checkKey, Stop, type StopKind } from "@/lib/residential/claude";
import { openDocuments, packHere } from "@/lib/residential/documents";
import type { Pair } from "@/lib/residential/engine";
import { getAccess, getFiles, setAccess, type Access } from "@/lib/residential/store";

export interface ResidentialState {
  /** Everything has been looked up on this device. */
  known: boolean;
  pair: Pair | null;
  /** The encrypted documents came with this copy of the app. */
  packed: boolean;
  access: Access | null;
  online: boolean;
  link: "checking" | "up" | "down";
  problem: { kind: StopKind; message: string } | null;
  /** Both documents are verified and a key is there. */
  ready: boolean;
  recheck: () => void;
}

/** A check stays good for this long. It is free and sends nothing but the name of the model. */
const FRESH_MS = 10 * 60_000;
let last: { key: string; at: number; problem: ResidentialState["problem"] } | null = null;

/** Documents, key and connection of Residential. Nothing here looks at the ones of Commercial. */
export function useResidential(): ResidentialState {
  const online = useOnline();
  const files = useLiveQuery(async () => (await getFiles())?.length ?? 0, []);
  const access = useLiveQuery(async () => (await getAccess()) ?? null, []);
  const [pair, setPair] = useState<Pair | null>();
  const [packed, setPacked] = useState<boolean>();
  const [link, setLink] = useState<{ link: ResidentialState["link"]; problem: ResidentialState["problem"] }>({ link: "checking", problem: null });

  useEffect(() => {
    if (files === undefined) return;
    let gone = false;
    void openDocuments().then((p) => !gone && setPair(p));
    if (!files) void packHere().then((p) => !gone && setPacked(p));
    return () => void (gone = true);
  }, [files]);

  const check = useCallback(
    async (force = false) => {
      if (!access || !online) return;
      const id = `${access.key} ${access.model}`;
      if (!force && last?.key === id && !last.problem && Date.now() - last.at < FRESH_MS) return setLink({ link: "up", problem: null });
      setLink((l) => (l.link === "up" ? l : { link: "checking", problem: l.problem }));
      const problem = await checkKey(access.key, access.model).then(
        () => null,
        (e) => (e instanceof Stop ? { kind: e.kind, message: e.message } : { kind: "network" as const, message: String(e) }),
      );
      last = { key: id, at: Date.now(), problem };
      setLink({ link: problem ? "down" : "up", problem });
    },
    [access, online],
  );
  useEffect(() => {
    void check();
    const back = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", back);
    // A dropped connection is looked at again by itself.
    const t = setInterval(() => last?.problem && void check(), 20_000);
    return () => {
      document.removeEventListener("visibilitychange", back);
      clearInterval(t);
    };
  }, [check]);

  const known = pair !== undefined && access !== undefined && (!!pair || packed !== undefined);
  return { known, pair: pair ?? null, packed: !!packed, access: access ?? null, online, ...link, ready: !!pair && !!access, recheck: () => void check(true) };
}

/** Tries a key first and only keeps it when Claude accepts it for the model. */
export async function connect(key: string, model: string): Promise<void> {
  await checkKey(key, model);
  last = { key: `${key} ${model}`, at: Date.now(), problem: null };
  await setAccess({ key, model, checkedAt: new Date().toISOString() });
}
