"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import type { ID } from "@/lib/types";

const NEW = "new";
const address = (map: ID | null | undefined, of?: ID) => {
  const u = new URL(window.location.href);
  for (const [k, v] of [["map", map === undefined ? null : (map ?? NEW)], ["of", of ?? null]] as const) v == null ? u.searchParams.delete(k) : u.searchParams.set(k, v);
  return u;
};

/**
 * Which map is open stands in the address. So Back closes the editor instead of leaving the page behind
 * it, and a reload in the middle of a drawing comes back to it.
 */
export function useOpenMap() {
  const params = useSearchParams();
  const at = params.get("map");
  // Whether there is a page of our own to go back to. After a reload there is none.
  const pushed = useRef(false);
  useEffect(() => {
    if (!at) pushed.current = false;
  }, [at]);
  return {
    open: !!at,
    /** Undefined for a new map. */
    mapId: at && at !== NEW ? at : undefined,
    /** The proposal the map is in, on a page that shows several. */
    of: params.get("of") ?? undefined,
    show(map: ID | null, of?: ID) {
      window.history.pushState(null, "", address(map, of));
      pushed.current = true;
    },
    hide() {
      if (pushed.current) window.history.back();
      else window.history.replaceState(null, "", address(undefined));
    },
  };
}
