"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";
import office from "./assets/office.webp";

/**
 * The drawing for medical and office accounts: the building as a picture on the left, as a silver line model on the
 * right. The lines draw themselves once when an account is first shown, then everything rests. It decorates. It never
 * measures or stands for the customer's own building, which is why it says so.
 */
type Point = [number, number];
const mix = (p: Point, q: Point, t: number) => p.map((v, i) => Math.round(v * (1 - t) + q[i] * t)).join();

/** One wall in perspective: its edge, and the lines that divide it. */
function wall(a: Point, b: Point, c: Point, d: Point, across: number, up: number, bold: boolean) {
  const at = (n: number) => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
  return [
    { d: `M${a}L${b}L${c}L${d}Z`, w: bold ? 2.8 : 1.8, o: bold ? 0.84 : 0.4 },
    { d: at(across).map((t) => `M${mix(a, b, t)}L${mix(d, c, t)}`).join(""), w: 1.1, o: bold ? 0.58 : 0.3 },
    { d: at(up).map((t) => `M${mix(a, d, t)}L${mix(b, c, t)}`).join(""), w: 1.4, o: bold ? 0.63 : 0.44 },
  ];
}
const LINES = [
  ...wall([1414, 238], [1754, 207], [1899, 264], [1414, 298], 12, 6, false),
  ...wall([1414, 297], [1899, 263], [1899, 498], [1414, 545], 18, 9, true),
  ...wall([987, 225], [1414, 200], [1414, 542], [988, 586], 14, 13, true),
  ...wall([759, 177], [1178, 147], [1414, 200], [988, 225], 14, 7, false),
  ...wall([1116, 426], [1434, 404], [1590, 443], [1271, 465], 11, 6, true),
  ...[0, 78, 156, 234].flatMap((y) => [
    { d: `M990 ${311 + y}l421 -28m0 17l487 -38l-139 -50l-344 23`, w: 2.5, o: 0.72 },
    { d: `M1411 ${300 + y}l-103 -40l451 -48`, w: 1, o: 0.5 },
  ]),
  { d: "M1271 466v147h21V465M1537 449v131h16V449M972 156v-30l153 -9 61 12v29l-169 13 -45 -15M1420 550l480 -52M990 226v355", w: 2.5, o: 0.77 },
];

/** Accounts whose lines were drawn since the app was opened. Coming back to one shows it at rest. */
const drawn = new Set<string>();

export function OfficeModel({ of, before }: { of: string; /** The drawing shown until this one is ready, or for good if it never is. */ before?: string }) {
  const [ready, setReady] = useState(false);
  const [draw] = useState(() => !drawn.has(of));
  useEffect(() => {
    let here = true;
    const img = new Image();
    img.src = office.src;
    img.decode().then(() => here && (drawn.add(of), setReady(true)), () => {});
    return () => void (here = false);
  }, [of]);
  // eslint-disable-next-line @next/next/no-img-element
  if (!ready) return before ? <img className="psx-art" src={before} alt="" decoding="async" /> : <div className="psx-model" />;
  return (
    <div className={clsx("psx-model", draw && "psx-model-draw")} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="psx-model-body" src={office.src} alt="" />
      <div className="psx-model-lines">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={office.src} alt="" />
        <svg viewBox="0 0 1983 793" fill="none" stroke="#ecf4ff">
          {LINES.map((l, i) => (
            <path key={i} d={l.d} strokeWidth={l.w} opacity={l.o} />
          ))}
        </svg>
      </div>
      <i className="psx-model-beam" />
    </div>
  );
}
