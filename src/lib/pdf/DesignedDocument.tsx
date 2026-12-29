/* eslint-disable jsx-a11y/alt-text */
import React from "react";
import { Document, Image, Link, Page, Path, Rect, Stop, LinearGradient, Defs, Svg, Text, View } from "@react-pdf/renderer";
import type { Op } from "../design/ops";
import type { PageOut } from "../design/layout";
import { MARK } from "../design/mark";
import type { Fonts } from "../design/type";

/** Draws measured pages. Every line of text already knows where it goes, so nothing moves here. */
export function DesignedDocument({ pages, fonts, title, author }: { pages: PageOut[]; fonts: Fonts; title: string; author: string }) {
  return (
    <Document title={title} author={author} subject="Commercial pest management proposal" creator="Orkin Proposal Studio" producer="Orkin Proposal Studio" language="en-US">
      {pages.map((p, i) => (
        <Page key={i} size={[p.w, p.h]} style={{ backgroundColor: p.bg }}>
          {p.ops.map((o, k) => (
            <Draw key={k} o={o} id={`${i}-${k}`} fonts={fonts} />
          ))}
        </Page>
      ))}
    </Document>
  );
}

const DIRECTION = { left: [0, 0, 1, 0], right: [1, 0, 0, 0], top: [0, 0, 0, 1], bottom: [0, 1, 0, 0] } as const;

function Draw({ o, id, fonts }: { o: Op; id: string; fonts: Fonts }) {
  const at = { position: "absolute", left: o.x, top: o.y } as const;
  switch (o.t) {
    case "rect":
      return <View style={{ ...at, width: o.w, height: o.h, backgroundColor: o.fill, ...(o.r ? { borderRadius: o.r } : {}) }} />;
    case "text": {
      const wide = fonts.width(o.text, { face: o.face, weight: o.weight as 400, size: o.size, track: o.track / o.size });
      const x = o.align === "right" ? o.x + o.w - wide + o.track : o.align === "center" ? o.x + (o.w - wide) / 2 : o.x;
      const line = (
        <Text wrap={false} style={{ position: "absolute", left: x, top: o.y - fonts.ascent(o.face, o.weight) * o.size, width: wide + o.size * 3, fontFamily: o.face, fontWeight: o.weight as 400, fontSize: o.size, letterSpacing: o.track, color: o.fill, lineHeight: 1.2 }}>
          {o.link ? (
            <Link src={o.link} style={{ color: o.fill, textDecoration: "none" }}>
              {o.text}
            </Link>
          ) : (
            o.text
          )}
        </Text>
      );
      return line;
    }
    case "image":
      return <Image src={o.src} style={{ ...at, width: o.w, height: o.h, objectFit: "cover", objectPosition: `${o.fx * 100}% ${o.fy * 100}%` }} />;
    case "fade": {
      const [x1, y1, x2, y2] = DIRECTION[o.from];
      return (
        <Svg style={{ ...at, width: o.w, height: o.h }} viewBox={`0 0 ${o.w} ${o.h}`}>
          <Defs>
            <LinearGradient id={`f${id}`} x1={x1} y1={y1} x2={x2} y2={y2}>
              <Stop offset="0%" stopColor={o.color} stopOpacity={o.strength} />
              <Stop offset="35%" stopColor={o.color} stopOpacity={o.strength * 0.72} />
              <Stop offset="70%" stopColor={o.color} stopOpacity={o.strength * 0.24} />
              <Stop offset="100%" stopColor={o.color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={o.w} height={o.h} fill={`url(#f${id})`} />
        </Svg>
      );
    }
    case "path":
      return (
        <Svg style={{ ...at, width: o.w, height: o.h }} viewBox={`0 0 ${o.vw} ${o.vh}`}>
          <Path d={o.d} fill={o.fill} />
        </Svg>
      );
    case "mark":
      return (
        <Svg style={{ ...at, width: o.w, height: (o.w * 82.1) / 164.1 }} viewBox="0 0 164.1 82.1">
          {MARK.map(([white, d], i) => (
            <Path key={i} d={d} fill={white ? "#FFFFFF" : "#E22734"} />
          ))}
        </Svg>
      );
    case "anchor":
      return <View id={o.id} style={{ ...at, width: 1, height: 1 }} />;
  }
}
