import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FieldProblem } from "@/lib/field/problem";
import { bids, copies, health, renewals } from "@/lib/field/records";
import { forgetCopies } from "@/lib/field/records/copies";
import { care, pack, SETS } from "../scripts/field/care.mjs";
import { readTable } from "../scripts/field/contracts.mjs";
import { makeCopies } from "../scripts/field/copies.mjs";
import { CsvReader, readCsv } from "../scripts/field/csv.mjs";
import { COLUMNS as HOME_COLUMNS, homeRow } from "../scripts/field/homes.mjs";
import { agencyName, collector, COLUMNS, factsOf, namesService, scopeText, stateOfZip, winner } from "../scripts/field/notices.mjs";
import { csv, hospital, notice, NOW, nursing, penalty, stand, survey } from "./field-records";

beforeEach(() => forgetCopies());
afterEach(() => forgetCopies());

const problem = (p: Promise<unknown>) => p.then(() => "no error", (e: Error) => (e instanceof FieldProblem ? e.message : `${e.name}: not for the rep`));
/** The app's own folder with these files in it. Everything else goes to `live`. */
const site = (files: Record<string, unknown>, live: (url: URL) => unknown = () => new Response("", { status: 404 })) =>
  stand(({ url }) => (url.pathname.startsWith("/field-data/") ? (files[url.pathname.slice(12)] ?? new Response("", { status: 404 })) : live(url)));

describe("reading a very large file", () => {
  it("quotes, commas and line breaks inside a field survive any cut", () => {
    const text = 'a,"b ""x"", y","line\r\nbreak"\r\n,"",3\n"last",1,';
    for (let size = 1; size < 12; size++) {
      const rows: string[][] = [];
      const reader = new CsvReader((r: string[]) => void rows.push(r));
      for (let i = 0; i < text.length; i += size) reader.push(text.slice(i, i + size));
      reader.end();
      expect(rows).toEqual([["a", 'b "x", y', "line\r\nbreak"], ["", "", "3"], ["last", "1", ""]]);
    }
  });

  it("reads the encoding of the agency, and refuses a file that broke off or lost a column", async () => {
    const rows: Record<string, string>[] = [];
    await readCsv(csv([notice({ Title: "The base’s pests" })]), (r: Record<string, string>) => void rows.push(r), { encoding: "windows-1252", columns: COLUMNS });
    expect(rows[0].Title).toBe("The base’s pests");
    const cut = csv([notice()]);
    const short = new Response(cut.body, { headers: { "content-length": "99999" } });
    await expect(readCsv(short, () => {})).rejects.toThrow("broke off");
    await expect(readCsv(csv([{ NoticeId: "x" }]), () => {}, { columns: COLUMNS })).rejects.toThrow("no longer has the columns");
  });
});

describe("the federal notices", () => {
  const from = (...rows: Record<string, string>[]) => {
    const c = collector({ now: NOW });
    for (const r of rows) c.row(r);
    return c.result().notices;
  };
  const id = (c: string) => ({ NoticeId: c.repeat(32) });

  it("one solicitation is one record: the newest version counts and keeps the place and the history of its deadline", () => {
    const [n, ...more] = from(
      notice({ ...id("a"), Type: "Presolicitation", PostedDate: "2026-11-24 07:00:00", ResponseDeadLine: "2027-01-10T10:00:00-05:00" }),
      notice({ ...id("c"), PostedDate: "2026-12-20 10:00:00", PopCity: "", PopState: "", PopZip: "", PopCountry: "" }),
      notice({ ...id("b"), PostedDate: "2026-12-01 09:00:00", ResponseDeadLine: "2027-01-10T10:00:00-05:00" }),
    );
    expect(more).toEqual([]);
    expect(n).toMatchObject({ noticeId: "c".repeat(32), placeFrom: "earlier", placeOfPerformance: { state: { code: "MI" }, city: { name: "Marquette" } }, actions: 3, match: "code" });
    expect(n.versions.map((v: { posted: string; type: string; deadline: string }) => [v.posted, v.type, v.deadline.slice(0, 10)])).toEqual([["2026-11-24", "Presolicitation", "2027-01-10"], ["2026-12-01", "Solicitation", "2027-01-10"], ["2026-12-20", "Solicitation", "2027-01-20"]]);
  });

  it("a later cancellation counts, also when it no longer mentions pests", () => {
    const [n] = from(notice(id("a")), notice({ ...id("b"), PostedDate: "2026-12-28 08:00:00", Title: "Canceled", NaicsCode: "", ClassificationCode: "", ResponseDeadLine: "" }));
    expect(n).toMatchObject({ noticeId: "b".repeat(32), title: "Canceled", placeOfPerformance: { state: { code: "MI" } } });
  });

  it("finds the place where the agency put it, and leaves out what is abroad", () => {
    const place = (over: Record<string, string>) => from(notice({ PopStreetAddress: "", PopCity: "", PopState: "", PopZip: "", PopCountry: "", ...over }))[0];
    expect(place({ PopZip: "49801" })).toMatchObject({ placeFrom: "zip", placeOfPerformance: { state: { code: "MI" } } });
    expect(place({ Description: "Location: Belcourt, ND" })).toMatchObject({ placeFrom: "text", placeOfPerformance: { city: { name: "Belcourt" }, state: { code: "ND" } } });
    expect(place({ Title: "Bird control aboard the depot, San Diego, CA" })).toMatchObject({ placeFrom: "text", placeOfPerformance: { city: { name: "San Diego" }, state: { code: "CA" } } });
    expect(place({ Title: "Pest control at Fort Riley, KS" })).toMatchObject({ placeFrom: "text", placeOfPerformance: { city: { name: "Fort Riley" }, state: { code: "KS" } } });
    for (const Title of ["Pest control services, Building 4, XX", "Integrated pest management, base year", "Pest control and trash removal, ID"]) expect(place({ Title }).placeOfPerformance, Title).toBeNull();
    expect(place({}).placeOfPerformance).toBeNull();
    expect(place({ PopCountry: "PHL" })).toBeUndefined();
    expect(place({ PopState: "JP-14" })).toBeUndefined();
  });

  it("knows a service from goods, and a package from a lease", () => {
    for (const s of ["Integrated Pest Management", "rodent control services", "Bed bug treatment", "Bat Exclusion", "Pest and Rodent"]) expect([s, namesService(s)]).toEqual([s, true]);
    for (const s of ["interior insect screen", "Rodent cages", "Bed Bug Oven", "bird control netting on balconies", "Grounds", "pests, theft and fire"]) expect([s, namesService(s)]).toEqual([s, false]);
    const other = { NaicsCode: "561720", ClassificationCode: "S201", Title: "Custodial Services", Description: "The contractor shall also perform pest control services in all buildings." };
    expect(from(notice(other))[0].match).toBe("text");
    expect(from(notice({ ...other, ClassificationCode: "X1AA" }))).toEqual([]);
  });

  it("keeps what is recent, and drops what ended long ago", () => {
    expect(from(notice({ PostedDate: "2024-05-01 10:00:00", ResponseDeadLine: "2024-06-01T10:00:00-05:00" }))).toEqual([]);
    expect(from(notice({ PostedDate: "2026-07-01 10:00:00", ResponseDeadLine: "2026-07-20T10:00:00-05:00" }))).toEqual([]);
    expect(from(notice({ PostedDate: "2026-11-01 10:00:00", ResponseDeadLine: "2026-12-01T10:00:00-05:00" }))).toHaveLength(1);
    expect(from(notice({ PostedDate: "2027-09-01 10:00:00" }))).toEqual([]);
  });

  it("names no contact person, no phone and no mailbox", () => {
    const text = "The contractor shall provide pest control services at the clinic. Contact Jordan Example at jordan@agency.example or 555-010-0199. COR: Mr. Sam Example will attend. A site visit is scheduled for January 8, 2027. All questions are due on or before January 10, 2027. Please send them to Alex Q. Example. The contract has one base year and four option years. This solicitation is set aside for small business. Question: May we visit at night?";
    const kept = JSON.stringify([scopeText(text), factsOf(text)]);
    expect(kept).not.toMatch(/Jordan|Sam|Alex|@|0199/);
    expect(scopeText(text)).toMatch(/^The contractor shall provide pest control services at the clinic\./);
    expect(Object.fromEntries(factsOf(text).map((f: { kind: string; text: string }) => [f.kind, f.text]))).toMatchObject({ visit: "A site visit is scheduled for January 8, 2027.", questions: "All questions are due on or before January 10, 2027.", term: "The contract has one base year and four option years.", eligibility: "This solicitation is set aside for small business." });
    const all = JSON.stringify(from(notice({ Description: text, Awardee: "HARBOR SERVICES INC 1 PRIVATE LN DETROIT 48201 USA", AwardNumber: "EXA1", AwardDate: "2026-12-20", "Award$": "5000" })));
    expect(all).not.toMatch(/PRIVATE|Jordan/);
  });

  it("keeps the winner's name without the address, and nothing when both can't be told apart", () => {
    expect(winner("HARBOR SERVICES, INC EXAMPLE CITY 48201-0965")).toBe("HARBOR SERVICES, INC");
    expect(winner("HARBOR PEST 30 N BIRCH AVE EXAMPLE CITY 48201 USA")).toBe("HARBOR PEST");
    expect(winner("HARBOR PEST Example City CA 93612 USA")).toBe("");
    expect(winner("  ")).toBe("");
  });

  it("writes agencies the way people say them, and knows a state by its ZIP code", () => {
    expect([agencyName("VETERANS AFFAIRS, DEPARTMENT OF"), agencyName("DEPT OF THE ARMY"), agencyName("GENERAL SERVICES ADMINISTRATION")]).toEqual(["Department of Veterans Affairs", "Department of the Army", "General Services Administration"]);
    expect(["48201", "49801", "79906", "00901", "20001", "1234", ""].map(stateOfZip)).toEqual(["MI", "MI", "TX", "PR", "DC", "", ""]);
  });

  describe("in the app", () => {
    const copy = (date: string, ...rows: Record<string, string>[]) => ({ "notices.json": { date, retrieved: `${date}T12:00:00.000Z`, rows: from(...rows) } });
    const ask = (files: Record<string, unknown>, input = { state: "MI", days: 90 }) => bids(input, { fetchImpl: site(files).fetchImpl, now: NOW });

    it("says it is a copy and of what day, with everything the desk needs", async () => {
      const { notices, ...rest } = await ask(copy("2027-01-04", notice({ SetASide: "Small Business Set Aside - Total" })));
      expect(rest).toMatchObject({ from: "copy", asOf: "2027-01-04", checkedAt: "2027-01-04T12:00:00.000Z", partial: false });
      expect(notices[0]).toMatchObject({ status: "Open", open: true, number: "EX-2027-1", agency: "Department of Veterans Affairs", city: "Marquette", state: "MI", address: "100 Birch Street, Marquette, MI 49855", deadline: "2027-01-20T17:00:00-05:00", setAside: "Small Business Set Aside - Total", office: "NETWORK OFFICE 12", zip: "49855", copy: true, url: `https://sam.gov/opp/${"a".repeat(32)}/view` });
    });

    it("calls nothing open once the copy is older than a week, or without an exact time", async () => {
      const old = await ask(copy("2026-12-26", notice()));
      expect([old.notices[0].status, old.partial]).toEqual(["Verify", true]);
      expect(old.warnings.join(" ")).toContain("This copy is 9 days old, so nothing in it is called open");
      forgetCopies();
      expect((await ask(copy("2027-01-04", notice({ ResponseDeadLine: "2027-01-20" })))).notices[0].status).toBe("Verify");
      forgetCopies();
      expect((await ask(copy("2027-01-04", notice({ ResponseDeadLine: "2027-01-03T10:00:00-05:00" })))).notices[0].status).toBe("Closed");
    });

    it("shows work without a place apart, and where else there is something open", async () => {
      const nowhere = { PopStreetAddress: "", PopCity: "", PopState: "", PopZip: "", PopCountry: "" };
      const r = await ask(copy("2027-01-04", notice({ ...id("b"), "Sol#": "EX-2", ...nowhere }), notice({ ...id("c"), "Sol#": "EX-3", PopState: "OH", PopCity: "Toledo", PopZip: "43601" })));
      expect(r.notices).toEqual([]);
      expect(r.unplaced?.map((n) => [n.number, n.state])).toEqual([["EX-2", ""]]);
      expect(r.elsewhere).toEqual([{ state: "OH", open: 1, watch: 0 }]);
      expect(r.warnings.join(" ")).toContain("No matches in this copy");
    });

    it("a missing copy is a plain sentence, and the next search tries again", async () => {
      const { fetchImpl, asked } = site({});
      expect(await problem(bids({ state: "MI", days: 90 }, { fetchImpl, now: NOW }))).toBe("The copy of the federal notices isn't on this site yet. Open SAM.gov under Agency links instead.");
      await problem(bids({ state: "MI", days: 90 }, { fetchImpl, now: NOW }));
      expect(asked).toHaveLength(2);
    });
  });
});

describe("nursing homes and hospitals", () => {
  const homes = [nursing(), nursing({ cms_certification_number_ccn: "239902", provider_name: "Harbor Care Center", provider_address: "5 Harbor Road", citytown: "Saginaw", zip_code: "48601" })];
  const book = new Map(homes.map((h) => [h.cms_certification_number_ccn, h]));
  const surveys = [survey(), survey({ deficiency_tag_number: "0925", survey_date: "2026-03-01" }), survey({ provider_name: "Former Operator", survey_date: "2025-01-10" }), survey({ ...homes[1], survey_date: "2026-05-05" } as never)];
  const file = {
    state: "MI", date: "2026-12-01", hospitalDate: "2026-11-15", retrieved: "2027-01-02T10:00:00.000Z",
    tables: { [SETS.nursing.id]: pack(homes, SETS.nursing.columns), [SETS.hospitals.id]: pack([hospital()], SETS.hospitals.columns), [SETS.surveys.id]: pack(surveys, SETS.surveys.columns, book), [SETS.penalties.id]: pack([penalty()], SETS.penalties.columns, book) },
  };

  it("repeats no address in the file, and gives it back unchanged", async () => {
    expect(JSON.stringify(file.tables[SETS.surveys.id])).not.toContain("Birch Street Care Center");
    const { fetchImpl } = site({ "care-mi.json": file });
    const r = await health({ kind: "nursing", state: "MI", ccn: "239901" }, { fetchImpl, now: NOW });
    expect(r).toMatchObject({ from: "copy", asOf: "2026-12-01", checkedAt: "2027-01-02T10:00:00.000Z" });
    expect(r.facilities[0]).toMatchObject({ name: "Birch Street Care Center", certifiedBeds: 80, occupancy: 71.5 });
    expect(r.records.map((x) => [x.date, x.code ?? x.type, x.amount])).toEqual([["2026-10-05", "F812", undefined], ["2026-10-05", "fine", 9750.5], ["2026-03-01", "F925", undefined]]);
    // The row of another operator stays out, and the rep is told.
    expect(r.warnings.join(" ")).toContain("different operator");
  });

  it("finds sanitation without a pest citation, in one city", async () => {
    const { fetchImpl } = site({ "care-mi.json": file });
    const r = await health({ kind: "nursing", state: "mi", city: "saginaw", sanitationOnly: true }, { fetchImpl, now: NOW });
    expect(r.facilities.map((f) => [f.name, f.records.length])).toEqual([["Harbor Care Center", 1]]);
  });

  it("asks only for the beds of a hospital live, and says when that fails", async () => {
    const report = [{ "Provider CCN": "239950", "State Code": "MI", "Street Address": "1 Meridian Way", City: "Detroit", "Zip Code": "48201", "Fiscal Year End Date": "2024-12-31", "Number of Beds": "210" }];
    const live = site({ "care-mi.json": file }, (url) => (url.pathname.startsWith("/data-api/") ? report : new Response("", { status: 500 })));
    const r = await health({ kind: "hospital", state: "MI", ccn: "239950" }, { fetchImpl: live.fetchImpl, now: NOW });
    expect(r).toMatchObject({ asOf: "2026-11-15", facilities: [{ hospitalBeds: 210, bedPeriodEnd: "2024-12-31" }] });
    expect(live.asked.filter((a) => a.url.hostname === "data.cms.gov")).toHaveLength(1);
    forgetCopies();
    const without = await health({ kind: "hospital", state: "MI", ccn: "239950" }, { fetchImpl: site({ "care-mi.json": file }).fetchImpl, now: NOW });
    expect(without.facilities[0].hospitalBeds).toBeUndefined();
    expect(without.warnings.join(" ")).toContain("bed report was unavailable");
  });

  it("covers Michigan, and says so for another state", async () => {
    expect(await problem(health({ kind: "nursing", state: "OH" }, { fetchImpl: site({ "care-mi.json": file }).fetchImpl }))).toContain("cover Michigan only");
  });

  it("the copy asks CMS for the needed columns and citations only, page after page", async () => {
    const seen: URL[] = [];
    const before = globalThis.fetch;
    const rows: Record<string, object[]> = { [SETS.nursing.id]: homes, [SETS.hospitals.id]: [hospital()], [SETS.surveys.id]: surveys, [SETS.penalties.id]: [penalty()] };
    globalThis.fetch = (async (u: string) => {
      const url = new URL(u);
      seen.push(url);
      if (url.pathname.includes("metastore")) return Response.json({ modified: "2026-11-15" });
      const all = rows[url.pathname.split("/")[6]];
      const at = Number(url.searchParams.get("offset"));
      return Response.json({ results: all.slice(at, at + 1), count: all.length });
    }) as typeof fetch;
    try {
      const made = await care();
      expect(made).toMatchObject({ state: "MI", date: "2026-12-01", hospitalDate: "2026-11-15", counts: { nursing: 2, hospitals: 1, surveys: 4, penalties: 1 } });
      const asked = seen.filter((u) => u.pathname.includes(SETS.surveys.id))[0].searchParams;
      expect([...asked].filter(([k]) => k.startsWith("conditions[1][value]")).map(([, v]) => v).sort()).toEqual(["0584", "0812", "0814", "0921", "0925"]);
      expect([...asked].filter(([k]) => k.startsWith("properties")).map(([, v]) => v)).not.toContain("deficiency_description");
    } finally {
      globalThis.fetch = before;
    }
  });
});

describe("assisted living", () => {
  const line = (over: Record<number, string> = {}) => Object.assign(["82", "AH", "AH820000001", "Birch Street Assisted Living", "100 Birch Street", "", "Detroit", "MI", "482010000", "3135550100", "90", "20260801", "20270731", "REGULAR", "Y", "N", "N", "Y", "N", "Y", "N", "N", "Birch Street Living, LLC", "YES", "PRIVATE ROAD 1", "", "Detroit", "MI", "48201", "3135550199", "ACTIVE"], over);

  it("keeps larger homes, and of the license holder only a company's name", () => {
    expect(homeRow(line())).toEqual(["AH820000001", "Birch Street Assisted Living", "", "100 Birch Street", "Detroit", "48201", "3135550100", 90, "2026-08-01", "2027-07-31", "REGULAR", 1, "Birch Street Living, LLC", "Wayne"]);
    expect(homeRow(line({ 22: "Jordan Example" }))![12]).toBe("");
    expect(homeRow(line({ 4: "2nd Floor", 5: "7 Harbor Road" }))!.slice(2, 4)).toEqual(["2nd Floor", "7 Harbor Road"]);
    for (const small of [{ 1: "AF" }, { 1: "AS" }, { 1: "AM" }, { 1: "XH", 10: "12" }, { 7: "OH" }, { 10: "0" }] as Record<number, string>[]) expect(homeRow(line(small))).toBeUndefined();
    expect(JSON.stringify(homeRow(line()))).not.toMatch(/PRIVATE|0199/);
  });

  it("shows capacity, license and the noted violation, those first", async () => {
    const rows = [homeRow(line({ 2: "AH820000002", 3: "Harbor House", 23: "NO", 10: "150" })), homeRow(line()), homeRow(line({ 2: "AL820000003", 1: "AL", 3: "Meridian Home", 23: "NO", 13: "1ST PROVISIONAL", 10: "18" }))];
    const { fetchImpl } = site({ "homes-mi.json": { state: "MI", date: "2027-01-03", retrieved: "2027-01-03T12:00:00.000Z", columns: HOME_COLUMNS, rows } });
    const r = await health({ kind: "assisted", state: "MI" }, { fetchImpl, now: NOW });
    expect(r).toMatchObject({ from: "copy", asOf: "2027-01-03", found: 3 });
    expect(r.facilities.map((f) => [f.name, f.licensedCapacity, f.listedStatus, f.ruleViolation])).toEqual([["Birch Street Assisted Living", 90, "Regular license", true], ["Meridian Home", 18, "Provisional license", false], ["Harbor House", 150, "Regular license", false]]);
    expect(r.facilities[0]).toMatchObject({ address: "100 Birch Street, Detroit, MI 48201", phone: "313-555-0100", source: { url: "https://adultfostercare.apps.lara.state.mi.us/Home/FacilityProfile/AH820000001" } });
    expect(r.facilities[0].scopeNotes![0]).toContain("doesn’t say which rule");
    expect((await health({ kind: "assisted", state: "MI", name: "harbor" }, { fetchImpl, now: NOW })).facilities.map((f) => f.name)).toEqual(["Harbor House"]);
    expect((await health({ kind: "assisted", state: "MI", name: "birch street living" }, { fetchImpl, now: NOW })).found).toBe(3);
    expect(await problem(health({ kind: "assisted", state: "OH" }, { fetchImpl, now: NOW }))).toBe("These licenses cover Michigan only.");
  });
});

describe("the state's own contracts", () => {
  const head = ["Contract ID", "Contract description", "Link to contract", "Vendor name", "Effective date", "Expiration date"];
  const page = (heads: string[], ...rows: string[][]) => `<table><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td><p>${c}</p></td>`).join("")}</tr>`).join("")}</table>`;
  const row = ["230000009901", "Pest Control &amp; Bird Control", '<a href="/dmva/doc/230000009901.pdf?rev=1&amp;hash=2">Archive</a>', "ORKIN EXAMPLE CO", "10/01/2023", "03/15/2027"];

  it("reads the table, and refuses another one", () => {
    expect(readTable(page(head, row))).toEqual([{ number: "230000009901", scope: "Pest Control & Bird Control", incumbent: "ORKIN EXAMPLE CO", start: "2023-10-01", end: "2027-03-15", document: "https://www.michigan.gov/dmva/doc/230000009901.pdf?rev=1&hash=2" }]);
    expect(readTable(page(head, [row[0], row[1], '<a href="https://evil.example/x">x</a>', row[3], row[4], row[5]]))[0].document).toBeUndefined();
    expect(() => readTable(page([...head.slice(0, 4), "Start", "End"], row))).toThrow("known form");
  });

  it("stands among the renewals with the date of its copy", async () => {
    const file = { state: "MI", date: "2027-01-02", retrieved: "2027-01-02T12:00:00.000Z", source: { title: "Example department", url: "https://www.michigan.gov/x" }, rows: readTable(page(head, row)) };
    const { fetchImpl } = site({ "contracts-mi.json": file }, (url) => (url.hostname === "services2.arcgis.com" ? { features: [] } : { results: [], page_metadata: {} }));
    const { contracts, warnings } = await renewals({ state: "MI", within: 90 }, { fetchImpl, now: NOW });
    expect(contracts).toHaveLength(1);
    expect(contracts[0]).toMatchObject({ level: "state", end: "2027-03-15", incumbent: "ORKIN EXAMPLE CO", source: { date: "2027-01-02" }, notes: ["Orkin holds this contract today, so this is a renewal to defend."] });
    expect(warnings[1]).toBe("The department’s contracts are from a copy of 2027-01-02. The others were read just now.");
  });
});

describe("making the copies", () => {
  const folder = () => fs.mkdtemp(path.join(os.tmpdir(), "copies-"));
  const good = (date: string) => ({ date, rows: [1], counts: { rows: 1 }, source: { title: "Example", url: "https://records.example" }, covers: "made up" });
  const enough = (d: { rows?: unknown[] }) => !!d.rows?.length;
  const quiet = { now: NOW, log: () => {} };

  it("writes each file with its date and a list of them, and keeps a fresh one", async () => {
    const out = await folder();
    let made = 0;
    const set = { one: { file: "one.json", make: async () => (made++, good("2027-01-03")), enough } };
    await fs.writeFile(path.join(out, "left-over.json"), "{}");
    const index = await makeCopies({ out, copies: set, keep: async () => Promise.reject(new Error("none")), ...quiet });
    expect(index.files.one).toMatchObject({ file: "one.json", date: "2027-01-03", retrieved: "2027-01-04T15:00:00.000Z", counts: { rows: 1 } });
    expect((await fs.readdir(out)).sort()).toEqual(["index.json", "one.json"]);
    await makeCopies({ out, copies: set, ...quiet, now: NOW + 3600_000 });
    expect(made).toBe(1);
    await makeCopies({ out, copies: set, ...quiet, now: NOW + 13 * 3600_000 });
    expect(made).toBe(2);
  });

  it("a source that fails twice keeps the published copy with its old date, and the others still come", async () => {
    const out = await folder();
    let tries = 0;
    const set = {
      bad: { file: "bad.json", make: async () => (tries++, Promise.reject(new Error("503"))), enough },
      empty: { file: "empty.json", make: async () => ({ ...good("2027-01-03"), rows: [] }), enough },
      fine: { file: "fine.json", make: async () => good("2027-01-03"), enough },
    };
    const index = await makeCopies({ out, copies: set, keep: async (name: string) => (name === "bad" ? { form: 1, ...good("2026-12-01"), retrieved: "2026-12-02T00:00:00.000Z" } : Promise.reject(new Error("no published copy"))), ...quiet });
    expect(tries).toBe(2);
    expect(index.files.bad).toMatchObject({ date: "2026-12-01", retrieved: "2026-12-02T00:00:00.000Z" });
    expect(Object.keys(index.files)).toEqual(["bad", "fine"]);
    expect((await fs.readdir(out)).sort()).toEqual(["bad.json", "fine.json", "index.json"]);
    // A published copy of another shape would only break the reader.
    const other = await makeCopies({ out: await folder(), copies: { bad: set.bad }, keep: async () => ({ ...good("2026-12-01"), form: 0 }), ...quiet });
    expect(other.files).toEqual({});
  });

  it("the app lists the copies it has, and none is no error", async () => {
    const entry = { file: "x", date: "2026-12-01", retrieved: "", counts: {}, covers: "", source: { title: "", url: "" } };
    expect(await copies({ fetchImpl: site({ "index.json": { made: "", files: { care: { ...entry, state: "MI" }, notices: { ...entry, date: "2027-01-03" } } } }).fetchImpl })).toEqual({ health: { state: "MI", date: "2026-12-01" }, bids: { date: "2027-01-03" } });
    forgetCopies();
    expect(await copies({ fetchImpl: site({}).fetchImpl })).toEqual({});
  });

  it("has a copy of its own of the files that are hardest to get, complete and with a date", async () => {
    for (const [file, enough] of [["care-mi.json", (d: any) => d.counts.nursing > 300 && d.counts.hospitals > 100], ["contracts-mi.json", (d: any) => d.counts.read > 20], ["notices.json", (d: any) => d.rows.length > 0]] as const) {
      const d = JSON.parse(await fs.readFile(`field/snapshots/${file}`, "utf8"));
      expect(d.form, file).toBe(1);
      expect(d.date, file).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(enough(d), file).toBe(true);
    }
    // Homes can be licensed to a person, so their file is only ever fetched.
    expect((await fs.readdir("field/snapshots")).sort()).toEqual(["care-mi.json", "contracts-mi.json", "notices.json"]);
  });
});
