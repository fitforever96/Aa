import React from "react";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { WorksheetModel } from "../profit/print";

/** The manager's copy of the Price & Profit worksheet. Marked internal on every page. */
const C = { red: "#C8102E", ink: "#1E1E21", ink2: "#44444A", ink3: "#6B6B73", line: "#DADBDE", card: "#F3F4F6", warn: "#8A5200" };
const S = StyleSheet.create({
  page: { fontFamily: "Lato", fontSize: 9, color: C.ink2, paddingTop: 52, paddingBottom: 48, paddingHorizontal: 44, lineHeight: 1.4 },
  h: { fontWeight: 900, fontSize: 9.5, color: C.red, textTransform: "uppercase", letterSpacing: 0.3, marginTop: 16, marginBottom: 5 },
  row: { flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: C.line, paddingVertical: 4.5, alignItems: "flex-start" },
  head: { fontWeight: 900, fontSize: 7.5, color: C.ink3, textTransform: "uppercase", letterSpacing: 0.2 },
  small: { fontSize: 8, color: C.ink3 },
});

function Table({ widths, head, rows, strongLast }: { widths: string[]; head: string[]; rows: string[][]; strongLast?: boolean }) {
  const cell = (x: string, i: number, style: object, key: number) => (
    <Text key={key} style={{ width: widths[i], paddingRight: i === widths.length - 1 ? 0 : 8, textAlign: /^(?:[−$\d—]|Profit|Amount|Revenue|Expenses|Margin|Labor$)/.test(x) && i > 0 && head[i] !== "How it was worked out" && head[i] !== "Period" ? "right" : "left", ...style }}>
      {x}
    </Text>
  );
  return (
    <View>
      <View style={S.row} wrap={false}>
        {head.map((x, i) => cell(x, i, S.head, i))}
      </View>
      {rows.map((r, n) => (
        <View key={n} style={S.row} wrap={false}>
          {r.map((x, i) => cell(x, i, { color: i === 0 || i === r.length - 1 ? C.ink : C.ink2, ...(strongLast && n === rows.length - 1 ? { fontWeight: 900, color: C.ink } : {}) }, i))}
        </View>
      ))}
    </View>
  );
}

export function WorksheetDocument({ m }: { m: WorksheetModel }) {
  return (
    <Document title={`INTERNAL worksheet, ${m.name}, version ${m.version}`} creator="Proposal Studio" author={m.preparedBy}>
      <Page size="LETTER" style={S.page} wrap>
        <View fixed style={{ position: "absolute", top: 0, left: 0, right: 0, height: 26, backgroundColor: C.ink, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 44 }}>
          <Text style={{ fontWeight: 900, fontSize: 8, color: "#fff", letterSpacing: 0.4 }}>INTERNAL. DO NOT SEND TO THE CUSTOMER.</Text>
          <Text style={{ fontWeight: 900, fontSize: 8, color: "#fff" }}>PRICE AND PROFIT</Text>
        </View>
        <View fixed style={{ position: "absolute", bottom: 20, left: 44, right: 44, flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={S.small}>Working estimate from Proposal Studio. It does not replace a Finance form.</Text>
          <Text style={S.small} render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`} />
        </View>

        <Text style={{ fontWeight: 900, fontSize: 20, color: C.ink, lineHeight: 1.15 }}>{m.name}</Text>
        <Text style={{ fontSize: 10, color: C.ink2, marginTop: 3 }}>{m.title}</Text>
        <Text style={{ ...S.small, marginTop: 3 }}>{[`Quote version ${m.version}`, m.period, m.date, m.preparedBy && `Prepared by ${m.preparedBy}`].filter(Boolean).join("  |  ")}</Text>

        <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }} wrap={false}>
          {m.totals.map((t) => (
            <View key={t.label} style={{ flex: 1, backgroundColor: C.card, borderRadius: 4, padding: 9 }}>
              <Text style={S.head}>{t.label}</Text>
              <Text style={{ fontWeight: 900, fontSize: 15, color: t.loss ? C.red : C.ink, marginTop: 3, lineHeight: 1.1 }}>{t.value}</Text>
              {!!t.sub && <Text style={{ ...S.small, marginTop: 2 }}>{t.sub}</Text>}
            </View>
          ))}
        </View>

        {m.missing.length > 0 && (
          <View style={{ marginTop: 12, borderWidth: 0.8, borderColor: C.warn, borderRadius: 4, padding: 9 }} wrap={false}>
            <Text style={{ fontWeight: 900, color: C.warn }}>Not complete. Profit and margin are held back until these are answered.</Text>
            {m.missing.map((x) => (
              <Text key={x}>{x}</Text>
            ))}
          </View>
        )}

        <Text style={S.h}>Review reminder</Text>
        <Text style={{ color: C.ink, fontWeight: 900 }}>{m.reminder.label}</Text>
        <Text>{m.reminder.text}</Text>
        {m.reminder.reasons.map((x) => (
          <Text key={x}>{x}</Text>
        ))}
        <Text style={S.small}>{m.reminder.rule}</Text>

        {m.periods.length > 0 && (
          <>
            <Text style={S.h}>By period</Text>
            <Table widths={["22%", "16%", "17%", "16%", "14%", "15%"]} head={["Period", "Revenue", "Expenses", "Profit", "Margin", "Labor"]} rows={m.periods} strongLast />
          </>
        )}

        <Text style={S.h}>Revenue</Text>
        <Table widths={["40%", "38%", "22%"]} head={["Charge", "How it was worked out", "Amount"]} rows={m.revenue} strongLast />
        {m.options.map((x) => (
          <Text key={x} style={{ ...S.small, marginTop: 3 }}>{x}</Text>
        ))}

        <Text style={S.h}>Expenses</Text>
        <Table widths={["26%", "42%", "15%", "17%"]} head={["Item", "How it was worked out", "Source", "Amount"]} rows={m.costs} strongLast />

        <Text style={S.h}>Assumptions</Text>
        {m.assumptions.map((x) => (
          <Text key={x} style={{ marginBottom: 2 }}>{x}</Text>
        ))}

        {m.versions.length > 1 && (
          <>
            <Text style={S.h}>Changes since the first version</Text>
            <Table widths={["22%", "16%", "17%", "16%", "14%", "15%"]} head={["Version", "Revenue", "Expenses", "Profit", "Margin", "Labor"]} rows={m.versions} />
          </>
        )}

        <View wrap={false}>
          <Text style={S.h}>Manager review</Text>
          {m.review ? (
            <>
              <Text style={{ color: C.ink, fontWeight: 900 }}>{m.review.head}</Text>
              <Text>{m.review.detail}</Text>
              {!!m.review.note && <Text>{m.review.note}</Text>}
              <Text style={S.small}>Recorded by hand in the app. This is not a verified approval.</Text>
            </>
          ) : (
            <View style={{ flexDirection: "row", gap: 18, marginTop: 22 }}>
              {["Reviewed by", "Role", "Date", "Decision"].map((x, i) => (
                <View key={x} style={{ flex: i === 0 ? 1.6 : 1, borderTopWidth: 0.8, borderTopColor: C.ink3, paddingTop: 3 }}>
                  <Text style={S.small}>{x}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </Page>
    </Document>
  );
}
