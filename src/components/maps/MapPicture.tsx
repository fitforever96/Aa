"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { Map as MapIcon } from "lucide-react";
import { mapPicture } from "@/lib/maps/pdf";
import type { PlacementMap } from "@/lib/maps/types";
import { hashOf } from "@/lib/quote/key";

/** Twice the size it is shown in, for sharp screens. */
const [WIDTH, HEIGHT] = [360, 240];
const KEEP = 60;
const drawn = new Map<string, Promise<string>>();
let last: Promise<unknown> = Promise.resolve();

/** One after the other, so a long list stays smooth, and only once for each saved drawing. */
function picture(key: string, m: PlacementMap): Promise<string> {
  const had = drawn.get(key);
  if (had) return had;
  const next = last.then(() => new Promise((r) => setTimeout(r))).then(() => mapPicture(m, WIDTH, HEIGHT));
  last = next.catch(() => drawn.delete(key));
  drawn.set(key, next);
  if (drawn.size > KEEP) drawn.delete(drawn.keys().next().value!);
  return next;
}

/** The map seen at an angle, small. While it is drawn, and when it can't be, a sign for a map stands there. */
export function MapPicture({ map, className }: { map: PlacementMap; className?: string }) {
  const key = `${map.id} ${map.savedAt ?? hashOf([map.width, map.depth, map.angle, map.pitch, map.objects, map.pins])}`;
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    picture(key, map)
      .then((s) => here && setSrc(s))
      .catch(() => {});
    return () => {
      here = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <span className={clsx("flex shrink-0 items-center justify-center overflow-hidden rounded-lg border hairline bg-[#0c141d]", className)} style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`Map of ${map.area || map.title}`} className="h-full w-full object-cover" />
      ) : (
        <MapIcon size={20} className="text-ink3" aria-hidden />
      )}
    </span>
  );
}
