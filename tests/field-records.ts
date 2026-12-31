/** Made-up rows in the shapes of the public sources. No business, person or contract here exists. */

export const NOW = Date.parse("2027-01-04T15:00:00Z");

type Reply = unknown | Error | Response;
export interface Asked {
  url: URL;
  init: RequestInit;
  body: Record<string, unknown>;
}

/** Stands in for the network: `answer` says what comes back for a request. Everything that was asked is kept. */
export function stand(answer: (asked: Asked) => Reply | Promise<Reply>) {
  const asked: Asked[] = [];
  const fetchImpl = (async (url: string | URL | Request, init: RequestInit = {}) => {
    const text = typeof init.body === "string" ? init.body : "";
    const one: Asked = { url: new URL(String(url), "https://app.example"), init, body: text.startsWith("{") ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text)) };
    asked.push(one);
    const said = await answer(one);
    if (said instanceof Error) throw said;
    return said instanceof Response ? said : Response.json(said);
  }) as typeof fetch;
  return { fetchImpl, asked };
}

/** One row of the federal contract search. */
export const award = (over: Record<string, unknown> = {}, place: Record<string, unknown> = {}) => ({
  generated_internal_id: "CONT_AWD_BIRCH1_3600_-NONE-_-NONE-", "Award ID": "BIRCH1", "Recipient Name": "MERIDIAN WORKS LLC", "Start Date": "2024-02-01", "End Date": "2027-01-31", "Award Amount": 42000,
  Description: "IGF::OT::IGF PEST CONTROL SERVICES", "Awarding Agency": "Department of Examples", "Awarding Sub Agency": "Department of Examples", NAICS: { code: "561710" }, PSC: { code: "S207" }, "Contract Award Type": "PURCHASE ORDER",
  "Primary Place of Performance": { state_code: "MI", city_name: "ANN ARBOR", county_name: "WASHTENAW", zip5: "48105", ...place }, ...over,
});

/** The award itself, with what the search leaves out. */
export const details = (row: ReturnType<typeof award>, over: Record<string, unknown> = {}, contract: Record<string, unknown> = {}) => ({
  piid: row["Award ID"], description: row.Description, type_description: "PURCHASE ORDER", total_obligation: 42000, base_and_all_options: 70000,
  period_of_performance: { start_date: row["Start Date"], end_date: row["End Date"], potential_end_date: "2029-01-31 00:00:00", last_modified_date: "2026-11-02" },
  latest_transaction_contract_data: { type_set_aside_description: "SMALL BUSINESS SET ASIDE - TOTAL", extent_competed_description: "COMPETED UNDER SAP", number_of_offers_received: "3", solicitation_identifier: "BIRCHQ1", ...contract },
  awarding_agency: { toptier_agency: { name: "Department of Examples" }, subtier_agency: { name: "Department of Examples" }, office_agency_name: "NETWORK OFFICE 10 (36C250)" }, funding_agency: { office_agency_name: "506-ANN ARBOR(00506)" },
  recipient: { recipient_name: "MERIDIAN WORKS LLC", location: { address_line1: "PRIVATE STREET 1" } }, place_of_performance: { city_name: "ANN ARBOR", state_code: "MI", zip5: "48105" }, executive_details: { officers: [{ name: "PRIVATE PERSON", amount: 1 }] }, ...over,
});

/** One row of SAM.gov's daily file. */
export const notice = (over: Record<string, string> = {}): Record<string, string> => ({
  NoticeId: "a".repeat(32), Title: "Pest Control Services", "Sol#": "EX-2027-1", "Department/Ind.Agency": "VETERANS AFFAIRS, DEPARTMENT OF", "Sub-Tier": "VETERANS AFFAIRS, DEPARTMENT OF", Office: "NETWORK OFFICE 12", PostedDate: "2026-12-20 10:00:00", Type: "Solicitation", ArchiveDate: "2027-03-01",
  SetASide: "", ResponseDeadLine: "2027-01-20T17:00:00-05:00", NaicsCode: "561710", ClassificationCode: "S207", PopStreetAddress: "100 Birch Street", PopCity: "Marquette", PopState: "MI", PopZip: "49855", PopCountry: "USA", Active: "Yes", AwardNumber: "", AwardDate: "", "Award$": "", Awardee: "", Description: "", ...over,
});

/** A text in the encoding of that file, in pieces of an odd size, so that every row is cut somewhere. */
export function csv(rows: Record<string, string>[], size = 37): Response {
  const head = Object.keys(rows[0]);
  const text = [head, ...rows.map((r) => head.map((h) => r[h] ?? ""))].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\r\n") + "\r\n";
  const bytes = Uint8Array.from(text, (c) => (c === "’" ? 0x92 : c.charCodeAt(0)));
  let at = 0;
  const body = new ReadableStream<Uint8Array>({ pull: (c) => (at >= bytes.length ? c.close() : c.enqueue(bytes.slice(at, (at += size)))) });
  return new Response(body, { headers: { "content-length": String(bytes.length), "last-modified": "Mon, 04 Jan 2027 04:30:00 GMT" } });
}

/** Two nursing homes and one hospital, as CMS writes them. */
export const nursing = (over: Record<string, string> = {}) => ({
  cms_certification_number_ccn: "239901", provider_name: "Birch Street Care Center", provider_address: "100 Birch Street", citytown: "Detroit", state: "MI", zip_code: "48201", countyparish: "Wayne", telephone_number: "3135550100",
  number_of_certified_beds: "80", average_number_of_residents_per_day: "71.5", provider_type: "Medicare and Medicaid", ownership_type: "For profit - Corporation", legal_business_name: "BIRCH STREET CARE LLC", chain_name: "", processing_date: "2026-12-01", ...over,
});
export const survey = (over: Record<string, string> = {}) => ({
  ...nursing(), survey_date: "2026-10-05", deficiency_prefix: "F", deficiency_tag_number: "0812", scope_severity_code: "E", deficiency_corrected: "Deficient, Provider has date of correction", correction_date: "2026-11-02", complaint_deficiency: "N", citation_under_idr: "N", citation_under_iidr: "N", ...over,
});
export const penalty = (over: Record<string, string> = {}) => ({ ...nursing(), penalty_date: "2026-10-05", penalty_type: "Fine", fine_id: "77", fine_amount: "9750.5", payment_denial_start_date: "", payment_denial_length_in_days: "", ...over });
export const hospital = (over: Record<string, string> = {}) => ({ facility_id: "239950", facility_name: "MERIDIAN HOSPITAL", address: "1 MERIDIAN WAY", citytown: "DETROIT", state: "MI", zip_code: "48201", countyparish: "WAYNE", telephone_number: "(313) 555-0150", hospital_type: "Acute Care Hospitals", hospital_ownership: "Voluntary non-profit - Private", ...over });
