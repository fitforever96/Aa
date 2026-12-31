import React from "react";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { KickoffModel } from "../ops/print";
import type { KickoffList } from "../ops/kickoff";

/**
 * The branch's copy of the kickoff brief, one page group for each site. Marked internal on every page.
 * `dense` sets it a little smaller, for a sheet that would otherwise run a few lines onto another page.
 */
const C = { red: "#C8102E", ink: "#1E1E21", ink2: "#44444A", ink3: "#6B6B73", line: "#DADBDE", card: "#F3F4F6", warn: "#8A5200" };
const S = StyleSheet.create({
  page: { fontFamily: "Lato", fontSize: 9.5, color: C.ink2, paddingTop: 44, paddingBottom: 42, paddingHorizontal: 44, lineHeight: 1.4 },
  h: { fontWeight: 900, fontSize: 9.5, color: C.red, textTransform: "uppercase", letterSpacing: 0.3, marginBottom: 4 },
  small: { fontSize: 8, color: C.ink3 },
});

interface Look {
  strong?: boolean;
  small?: boolean;
  dense?: boolean;
}

function List({ l, strong, small, dense }: { l: Pick<KickoffList, "title" | "items" | "steps"> } & Look) {
  const [first, ...rest] = l.items;
  const tight = small ? { fontSize: dense ? 7.4 : 8, lineHeight: dense ? 1.26 : 1.32 } : {};
  const row = (x: string, i: number) => (
    <View key={i} style={{ flexDirection: "row", marginBottom: small || dense ? 1.2 : 2.5 }} wrap={false}>
      {l.steps ? (
        <View style={{ width: 16 }}>
          <View style={{ width: 8.5, height: 8.5, borderWidth: 0.9, borderColor: C.ink3, borderRadius: 1.5, marginTop: 2.2 }} />
        </View>
      ) : (
        <Text style={{ width: 10, color: C.red, ...tight }}>•</Text>
      )}
      <Text style={{ flex: 1, color: strong ? C.ink : C.ink2, ...tight }}>{x}</Text>
    </View>
  );
  // The heading stays with its first line.
  return (
    <View style={{ marginTop: dense ? 7 : 10 }}>
      <View wrap={false}>
        <Text style={dense ? [S.h, { fontSize: 8.6, marginBottom: 2.5 }] : S.h}>{l.title}</Text>
        {first != null && row(first, 0)}
      </View>
      {rest.map((x, i) => row(x, i + 1))}
    </View>
  );
}

/** Two short lists side by side. They move to the next page together, because columns can't break cleanly. */
const Pair = ({ a, b, ...look }: { a?: KickoffList; b?: KickoffList } & Look) =>
  a && b ? (
    <View style={{ flexDirection: "row", gap: 22 }} wrap={false}>
      <View style={{ flex: 1 }}>
        <List l={a} {...look} />
      </View>
      <View style={{ flex: 1 }}>
        <List l={b} {...look} />
      </View>
    </View>
  ) : a || b ? (
    <List l={(a ?? b)!} {...look} />
  ) : null;

export function KickoffDocument({ m, dense, onPages }: { m: KickoffModel; dense?: boolean; onPages?: (n: number) => void }) {
  const k = m.kickoff;
  return (
    <Document title={`INTERNAL kickoff, ${k.where}, version ${k.version}`} creator="Proposal Studio" author={m.preparedBy}>
      {k.sites.map((s, n) => {
        const get = (lists: KickoffList[], key: KickoffList["key"]) => lists.find((l) => l.key === key);
        const single = n === 0 && s.services.length === 1;
        const people = { key: "access" as const, title: "People", items: k.people.length ? k.people.map((p) => `${p.role}: ${p.who}`) : ["Nobody is named yet."] };
        return (
          <Page key={s.id} size="LETTER" style={dense ? [S.page, { fontSize: 8.7, lineHeight: 1.32, paddingTop: 40, paddingBottom: 38 }] : S.page} wrap>
            <View fixed style={{ position: "absolute", top: 0, left: 0, right: 0, height: 26, backgroundColor: C.ink, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 44 }}>
              <Text style={{ fontWeight: 900, fontSize: 8, color: "#fff", letterSpacing: 0.4 }}>INTERNAL. FOR THE BRANCH ONLY.</Text>
              <Text style={{ fontWeight: 900, fontSize: 8, color: "#fff" }}>{m.stamp.toUpperCase()}</Text>
            </View>
            <View fixed style={{ position: "absolute", bottom: 20, left: 44, right: 44, flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={S.small}>{`${k.where}. Quote version ${k.version}. ${m.date}.`}</Text>
              <Text style={S.small} render={({ pageNumber, totalPages }) => (totalPages && onPages?.(totalPages), `${pageNumber} of ${totalPages}`)} />
            </View>

            <Text style={{ fontWeight: 900, fontSize: 20, color: C.ink, lineHeight: 1.15 }}>{s.name}</Text>
            <Text style={{ fontSize: 10, color: C.ink2, marginTop: 3 }}>{[s.address, k.sites.length > 1 && `Site ${n + 1} of ${k.sites.length}`].filter(Boolean).join("  |  ")}</Text>
            <View style={{ marginTop: dense ? 7 : 9, borderRadius: 4, padding: dense ? 7 : 9, backgroundColor: C.card, borderLeftWidth: 3, borderLeftColor: m.warn ? C.warn : C.red }} wrap={false}>
              <Text style={{ fontWeight: 900, color: m.warn ? C.warn : C.ink }}>{m.headline}</Text>
              <Text>{m.detail}</Text>
            </View>

            {n === 0 && m.changes.length > 0 && <List l={{ title: `What changed since version ${m.since}`, items: m.changes }} strong dense={dense} />}
            {s.services.map((x) => (
              <View key={x.id}>
                {s.services.length > 1 && (
                  <View style={{ marginTop: 14, borderBottomWidth: 0.8, borderBottomColor: C.line, paddingBottom: 3 }} wrap={false} minPresenceAhead={60}>
                    <Text style={{ fontWeight: 900, fontSize: 12, color: C.ink }}>{x.name}</Text>
                    <Text style={S.small}>{x.timing}</Text>
                  </View>
                )}
                {get(x.lists, "sold") && <List l={get(x.lists, "sold")!} strong dense={dense} />}
                <Pair a={get(x.lists, "existing")} b={get(x.lists, "purchase")} dense={dense} />
                <Pair a={get(x.lists, "install")} b={get(x.lists, "recurring")} dense={dense} />
                {single ? <Pair a={get(x.lists, "rotation")} b={get(s.lists, "reporting")} dense={dense} /> : <Pair a={get(x.lists, "rotation")} dense={dense} />}
              </View>
            ))}
            {n > 0 && s.lists.map((l) => <List key={l.key} l={l} dense={dense} />)}
            {n === 0 && (
              <>
                {get(s.lists, "sold") && <List l={get(s.lists, "sold")!} strong dense={dense} />}
                <Pair a={get(s.lists, "first")} b={{ key: "first", title: "Open questions", items: m.open.length ? m.open : ["None."], steps: m.open.length > 0 }} strong dense={dense} />
                {get(s.lists, "start") && <List l={get(s.lists, "start")!} dense={dense} />}
                {get(s.lists, "maps") && <List l={get(s.lists, "maps")!} dense={dense} />}
                <Pair a={people} b={get(s.lists, "access")} dense={dense} />
                {!single && <Pair a={get(s.lists, "reporting")} dense={dense} />}
                {m.settled.length > 0 && <List l={{ title: "Settled", items: m.settled }} dense={dense} />}
                <Pair a={get(s.lists, "customer")} b={get(s.lists, "exclusions")} small dense={dense} />
              </>
            )}
          </Page>
        );
      })}
    </Document>
  );
}
