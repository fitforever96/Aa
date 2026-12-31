// The public sources of the acceptance run. Every business, address, contract and number in here is made up.
// Each source answers in the shape of the real one, can be told to fail or to be slow, and writes down what it was asked.
import { pack, SETS } from "../care.mjs";
import { collector } from "../notices.mjs";

/** The day on which all of this happens. The browser's clock is set to it, so the run gives the same answer in a year. */
export const TODAY = "2026-12-31";
const DAY = 86_400_000;
export const day = (n) => new Date(Date.parse(TODAY) + n * DAY).toISOString().slice(0, 10);

// ───────── Detroit's restaurants ─────────

const near = (i) => ({ latitude: 42.33 + i * 0.006, longitude: -83.05 - i * 0.009 });
const place = (id, name, address, zip, i, more = {}) => ({ establishment_id: id, establishment_name: name, establishment_type: "Food Service Establishment", establishment_status: "Open", address, city: "Detroit", zip_code: zip, ...near(i), ...more });
export const PLACES = [
  place(901001, "BIRCH STREET DINER", "218 BIRCH ST", "48201", 0),
  place(901002, "MERIDIAN LUNCH ROOM", "900 MERIDIAN AVE", "48202", 1),
  place(901003, "ALDER CREEK KITCHEN", "77 ALDER ST", "48207", 2),
  place(901004, "HARBOR LANE DELI", "12 HARBOR LN", "48207", 3),
  place(901005, "CEDAR FALLS GRILL", "450 CEDAR ST", "48210", 4),
  place(901006, "NORTHLINE CAFE", "31 NORTHLINE RD", "48211", 5, { latitude: null, longitude: null }),
];
let nr = 0;
/** One finding. `fixed` is the day of the correction, true for one without a date, false for none, undefined for not stated. */
const cite = (id, date, code, fixed) => ({
  establishment_id: id, establishment_name: PLACES.find((p) => p.establishment_id === id).establishment_name, inspection_id: Number(`${id}`.slice(-2)) * 10_000 + Number(date.slice(5).replace("-", "")),
  inspection_date: date, inspection_violation_id: `V-${++nr}`, violation_code: code, violation_type: "Core", area_description: "Kitchen", item_description: "", sub_item: "", problem_description: "",
  is_corrected: fixed === undefined ? null : fixed ? "True" : "False", corrected_date: typeof fixed === "string" ? fixed : null,
});
export const CITED = [
  // Cleaning on three days, twice on one of them, never a pest code.
  cite(901001, day(-20), "6-501.12", false), cite(901001, day(-20), "6-501.13", false), cite(901001, day(-75), "6-501.12", day(-61)), cite(901001, day(-140), "4-602.13", day(-120)),
  // Waste on two days, both corrected.
  cite(901002, day(-30), "5-501.113", day(-16)), cite(901002, day(-110), "5-501.115", day(-96)),
  // Cleaning on two days and a pest code.
  cite(901003, day(-15), "6-501.12"), cite(901003, day(-90), "6-501.12", true), cite(901003, day(-90), "6-501.111", day(-80)),
  // Two different topics on two days: nothing repeated.
  cite(901004, day(-40), "5-501.113", day(-30)), cite(901004, day(-70), "3-305.11", day(-60)),
  // The same code again on the day the first one was corrected is that correction, not a second event.
  cite(901005, day(-60), "6-501.12", day(-46)), cite(901005, day(-46), "6-501.12", day(-46)),
  // No place on the map.
  cite(901006, day(-25), "6-501.114", false), cite(901006, day(-95), "6-501.114", day(-80)),
];
export const VISITS = [...new Map(CITED.map((c) => [c.inspection_id, { establishment_id: c.establishment_id, establishment_name: c.establishment_name, inspection_id: c.inspection_id, inspection_type: "Routine Inspection", inspection_date: c.inspection_date, is_in_compliance: "True", num_priority_violations: 0, num_foundation_violations: 1, num_core_violations: 2, num_corrected_violations: 0 }])).values()];

const rows = (list) => ({ features: list.map((attributes) => ({ attributes })) });
const idsIn = (where) => (/establishment_id IN \(([\d,]+)\)/.exec(where)?.[1] ?? /establishment_id = (\d+)/.exec(where)?.[1] ?? "").split(",").filter(Boolean).map(Number);
const from = (where) => /(?:inspection_date|issued_date|sale_date) >= DATE '([\d-]+)'/.exec(where)?.[1] ?? "";
const codes = (where) => [...(/violation_code IN \(([^)]*)\)/.exec(where)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
function foodTable(table, p) {
  const where = p.get("where") ?? "", ids = idsIn(where), since = from(where);
  if (table === 0) {
    if (ids.length) return rows(PLACES.filter((x) => ids.includes(x.establishment_id)));
    const words = (/LIKE '%([^']*)%'/.exec(where)?.[1] ?? "").split("%"), zip = /zip_code = '(\d+)'/.exec(where)?.[1];
    return rows(PLACES.filter((x) => (zip ? x.zip_code === zip : words.every((w) => `${x.establishment_name} ${x.address}`.includes(w)))));
  }
  const list = (table === 1 ? VISITS : CITED).filter((x) => (!ids.length || ids.includes(x.establishment_id)) && (!since || x.inspection_date >= since));
  if (table === 1) return rows(list.sort((a, b) => b.inspection_date.localeCompare(a.inspection_date)));
  const wanted = codes(where), cited = list.filter((x) => !wanted.length || wanted.includes(x.violation_code));
  return rows(p.get("outStatistics") ? [...new Map(cited.map((c) => [`${c.establishment_id} ${c.violation_code} ${c.inspection_date}`, { establishment_id: c.establishment_id, violation_code: c.violation_code, inspection_date: c.inspection_date, n: 1 }])).values()] : cited);
}

// ───────── Detroit's permits, sales, parcels, contracts and tickets ─────────

export const PERMITS = [
  { record_id: "BLD-MADE-1", issued_date: day(-3), permit_type: "New", proposed_use_type: "Warehouse", current_use_type: "", use_group: "S-1", address: "1200 QUARRY RD", parcel_id: "09001200.", zip_code: "48211", latitude: 42.378, longitude: -83.05 },
  { record_id: "BLD-MADE-2", issued_date: day(-9), permit_type: "Alteration", proposed_use_type: "Restaurant", current_use_type: "", use_group: "A-2", address: "640 ORCHARD ST", parcel_id: "09000640.", zip_code: "48226", latitude: 42.334, longitude: -83.049 },
  { record_id: "BLD-MADE-3", issued_date: day(-14), permit_type: "Alteration", proposed_use_type: "Single Family", current_use_type: "", use_group: "R-3", address: "5 HOME ST", parcel_id: "09000005.", zip_code: "48226", latitude: 42.334, longitude: -83.049 },
];
export const SALES = [
  { sale_id: 70001, parcel_id: "09000880.", address: "880 FOUNDRY ST", sale_date: day(-12), amt_sale_price: 850000, term_of_sale: "03-ARM'S LENGTH", sale_verification: "DEED", sale_instrument: "WD", pct_property_transferred: 100, is_multi_parcel_sale: "false", property_class_code: "301", property_class_description: "INDUSTRIAL", latitude: 42.351, longitude: -83.02, zip_code: "48207" },
];
const box = (lat, lon, w, h) => [[[lon - w, lat - h], [lon + w, lat - h], [lon + w, lat + h], [lon - w, lat + h], [lon - w, lat - h]]];
/** One property nobody has looked up before, with its own floor area. */
export const LOT = { address: "300 EXAMPLE AVE", parcel_number: "09000300.", lat: 42.3412, lon: -83.0611, floor: 41250, land: 98010 };
const parcels = {
  parcel: () => [{ attributes: { address: LOT.address, parcel_number: LOT.parcel_number, property_class_desc: "INDUSTRIAL", use_code_desc: "WAREHOUSE", total_square_footage: LOT.land, total_acreage: 2.25, frontage: 210, depth: 460, num_bldgs: 1, total_floor_area: LOT.floor, year_built: 1961, zoning: "M3" }, geometry: { rings: box(LOT.lat, LOT.lon, 0.00055, 0.00045) } }],
  footprint: () => [{ attributes: { parcel_id: LOT.parcel_number, address: LOT.address, parcel_number: LOT.parcel_number, status: "current" }, geometry: { rings: box(LOT.lat, LOT.lon, 0.0004, 0.0003) } }],
  inspections: () => [{ attributes: { parcel_id: LOT.parcel_number, parcel_address: LOT.address, property_class_description: "INDUSTRIAL", use_code_description: "WAREHOUSE", latest_inspection_date: day(-200), latest_inspection_type: "Annual", latest_inspection_result: "PASSED", longitude: LOT.lon, latitude: LOT.lat } }],
};
const mine = (list, p) => ({ features: !p.get("where") || p.get("where").includes(LOT.address) || p.get("where").includes(LOT.parcel_number.replace(".", "")) ? list : [] });
const cityContract = (number, supplier, description, end, more = {}) => ({ number, supplier, description, status: "Active", start_date: Date.parse(day(-700)), end_date: Date.parse(end), amount: 90000, contract_link: "https://detroitmi.gov/example.pdf", po_type: "CONTRACT", ...more });
export const CITY_CONTRACTS = [
  cityContract("6009001", "HARBOR EXTERMINATING", "PEST CONTROL SERVICES FOR GSD. ONE YEAR EXTENSION OF TIME", day(12)),
  cityContract("6009002", "ORKIN LLC", "RODENT CONTROL AT CITY AIRPORT", day(95)),
];
const TICKETS = [
  { ticket_id: 81001, ordinance_law: "42-2-97(a)", ordinance_description: "Solid waste on the property", disposition: "Responsible by Default", ticket_issued_date: day(-21), hearing_date: day(-2), amt_fine: 500, amt_judgment: 580, amt_balance_due: 580, payment_status: "NO PAYMENT APPLIED", parcel_id: LOT.parcel_number, latitude: LOT.lat, longitude: LOT.lon },
  { ticket_id: 81002, ordinance_law: "8-15-105", ordinance_description: "Rodent harborage", disposition: "Not responsible by City Dismissal", ticket_issued_date: day(-50), hearing_date: day(-30), amt_fine: 500, amt_judgment: 0, amt_balance_due: 0, payment_status: "NO PAYMENT APPLIED", parcel_id: LOT.parcel_number, latitude: LOT.lat, longitude: LOT.lon },
];

// ───────── Federal contracts ─────────

const award = (id, who, end, more = {}, at = {}) => ({
  generated_internal_id: `CONT_AWD_${id}_3600_-NONE-_-NONE-`, "Award ID": id, "Recipient Name": who, "Start Date": day(-330), "End Date": end, "Award Amount": 42000, Description: "IGF::OT::IGF PEST CONTROL SERVICES", "Awarding Agency": "Department of Examples", "Awarding Sub Agency": "Department of Examples",
  NAICS: { code: "561710" }, PSC: { code: "S207" }, "Contract Award Type": "PURCHASE ORDER", "Primary Place of Performance": { state_code: "MI", city_name: "MARQUETTE", county_name: "MARQUETTE", zip5: "49855", ...at }, ...more,
});
export const AWARDS = [award("MADE24001", "MERIDIAN PEST WORKS LLC", day(20)), award("MADE24002", "CEDAR PEST CO", day(150), {}, { city_name: "FLINT", zip5: "48502" }), award("MADE24003", "ALDER BUG SERVICE INC", day(330), {}, { city_name: "SAGINAW", zip5: "48601" })];
const detail = (r) => ({
  piid: r["Award ID"], description: r.Description, type_description: "PURCHASE ORDER", total_obligation: 42000, base_and_all_options: 70000, period_of_performance: { start_date: r["Start Date"], end_date: r["End Date"], potential_end_date: r["Award ID"] === "MADE24002" ? `${day(880)} 00:00:00` : r["End Date"], last_modified_date: day(-40) },
  latest_transaction_contract_data: { type_set_aside_description: "NO SET ASIDE USED.", extent_competed_description: "COMPETED UNDER SAP", number_of_offers_received: "3", solicitation_identifier: "MADEQ1" },
  awarding_agency: { toptier_agency: { name: "Department of Examples" }, subtier_agency: { name: "Department of Examples" }, office_agency_name: "NETWORK OFFICE 10 (36C250)" }, funding_agency: { office_agency_name: "506-EXAMPLE CLINIC(00506)" },
  recipient: { recipient_name: r["Recipient Name"] }, place_of_performance: { city_name: r["Primary Place of Performance"].city_name, state_code: "MI", zip5: r["Primary Place of Performance"].zip5 },
});

// ───────── The copies the app publishes with itself ─────────

const id = (c) => c.repeat(32);
const notice = (over) => ({ NoticeId: id("a"), Title: "Pest Control Services", "Sol#": "MADE-26-Q-0001", "Department/Ind.Agency": "EXAMPLES, DEPARTMENT OF", "Sub-Tier": "EXAMPLES, DEPARTMENT OF", Office: "NETWORK OFFICE 12", PostedDate: `${day(-6)} 10:00:00`, Type: "Solicitation", ArchiveDate: day(60), SetASide: "", ResponseDeadLine: `${day(9)}T17:00:00-05:00`, NaicsCode: "561710", ClassificationCode: "S207", PopStreetAddress: "100 Birch Street", PopCity: "Marquette", PopState: "MI", PopZip: "49855", PopCountry: "USA", Active: "Yes", AwardNumber: "", AwardDate: "", "Award$": "", Awardee: "", Description: "The contractor shall provide pest control services at the clinic. A site visit is scheduled for January 5, 2027. All questions are due on or before January 6, 2027.", ...over });
/** A notice that names no other date. */
const PLAIN = "The contractor shall provide pest control services at the clinic.";
export const NOTICES = [
  // Open, posted twice: the second time the deadline moved.
  notice({ NoticeId: id("b"), PostedDate: `${day(-20)} 09:00:00`, ResponseDeadLine: `${day(4)}T17:00:00-05:00` }), notice({}),
  notice({ NoticeId: id("c"), "Sol#": "MADE-26-Q-0002", Title: "Rodent Control Services, Harbor Station", ResponseDeadLine: `${day(-5)}T17:00:00-05:00`, PostedDate: `${day(-30)} 10:00:00` }),
  notice({ NoticeId: id("d"), "Sol#": "MADE-26-Q-0003", Title: "CANCELED - Bed Bug Treatment Services", PostedDate: `${day(-4)} 10:00:00` }),
  notice({ NoticeId: id("e"), "Sol#": "MADE-26-Q-0004", Title: "Integrated Pest Management, day only", ResponseDeadLine: day(15), Description: PLAIN }),
  notice({ NoticeId: id("f"), "Sol#": "MADE-26-Q-0005", Title: "Insect Control Services, no zone", ResponseDeadLine: `${day(16)}T14:00:00`, Description: PLAIN }),
  notice({ NoticeId: id("1"), "Sol#": "MADE-26-R-0006", Title: "Pest Control Services, market research", Type: "Sources Sought", ResponseDeadLine: `${day(25)}T12:00:00-05:00` }),
  notice({ NoticeId: id("2"), "Sol#": "MADE-26-Q-0007", Title: "Pest Control Services, Toledo", PopState: "OH", PopCity: "Toledo", PopZip: "43601" }),
];
const home = (ccn, name, street, more = {}) => ({ cms_certification_number_ccn: ccn, provider_name: name, provider_address: street, citytown: "Detroit", state: "MI", zip_code: "48201", countyparish: "Wayne", telephone_number: "3135550100", number_of_certified_beds: "80", average_number_of_residents_per_day: "71.5", provider_type: "Medicare and Medicaid", ownership_type: "For profit - Corporation", legal_business_name: `${name.toUpperCase()} LLC`, chain_name: "", processing_date: "2026-12-01", ...more });
export const HOMES = [home("239901", "Birch Street Care Center", "100 Birch Street"), home("239902", "Harbor View Nursing", "14 Harbor Lane", { number_of_certified_beds: "120", average_number_of_residents_per_day: "98.2" }), home("239903", "Alder Rest Home", "8 Alder Street", { number_of_certified_beds: "", average_number_of_residents_per_day: "" })];
const survey = (h, date, tag, fixed, more = {}) => ({ ...h, survey_date: date, deficiency_prefix: "F", deficiency_tag_number: tag, scope_severity_code: "E", deficiency_corrected: fixed ? "Deficient, Provider has date of correction" : "Deficient, Provider has no plan of correction", correction_date: fixed ?? "", complaint_deficiency: "N", citation_under_idr: "N", citation_under_iidr: "N", ...more });
export const SURVEYS = [survey(HOMES[0], "2026-08-11", "0812", "2026-09-02"), survey(HOMES[0], "2025-07-15", "0812", "2025-08-20"), survey(HOMES[0], "2025-07-15", "0925", "2025-08-20"), survey(HOMES[1], "2026-06-03", "0812", undefined, { citation_under_idr: "Y" })];
const PENALTIES = [{ ...HOMES[0], penalty_date: "2026-08-11", penalty_type: "Fine", fine_id: "77", fine_amount: "9750.5", payment_denial_start_date: "", payment_denial_length_in_days: "" }];
const HOSPITALS = [{ facility_id: "239950", facility_name: "MERIDIAN EXAMPLE HOSPITAL", address: "1 MERIDIAN WAY", citytown: "DETROIT", state: "MI", zip_code: "48201", countyparish: "WAYNE", telephone_number: "(313) 555-0150", hospital_type: "Acute Care Hospitals", hospital_ownership: "Voluntary non-profit - Private", processing_date: "2026-11-20" }];

export function copies({ notices = NOTICES, made = TODAY } = {}) {
  const c = collector({ now: Date.parse(`${made}T12:00:00Z`) });
  for (const n of notices) c.row(n);
  const known = new Map(HOMES.map((h) => [h.cms_certification_number_ccn, h])), retrieved = `${made}T12:00:00.000Z`;
  const files = {
    "notices.json": { form: 1, date: made, retrieved, rows: c.result().notices },
    "care-mi.json": {
      form: 1, state: "MI", date: "2026-12-01", hospitalDate: "2026-11-20", retrieved,
      tables: { [SETS.nursing.id]: pack(HOMES, SETS.nursing.columns), [SETS.hospitals.id]: pack(HOSPITALS, [...SETS.hospitals.columns, "processing_date"]), [SETS.surveys.id]: pack(SURVEYS, SETS.surveys.columns, known), [SETS.penalties.id]: pack(PENALTIES, SETS.penalties.columns, known) },
    },
    "homes-mi.json": { form: 1, state: "MI", date: "2026-12-30", retrieved, columns: ["license", "name", "extra", "street", "city", "zip", "phone", "capacity", "from", "to", "status", "violation", "holder", "county"], rows: [["AH990000001", "Cedar Example Assisted Living", "", "20 Cedar Street", "Detroit", "48210", "3135550160", 64, "2026-03-01", "2027-02-28", "REGULAR", 1, "Cedar Example LLC", "Wayne"]] },
    "contracts-mi.json": { form: 1, state: "MI", date: "2026-12-28", retrieved, source: { title: "Example department · Current contracts", url: "https://www.michigan.gov/dmva/state-operations/financial-services/current-contracts" }, rows: [{ number: "239900000001", scope: "Pest Control Contract, Example Armories", incumbent: "NORTHLINE PEST LLC", start: "2024-01-01", end: day(240) }] },
  };
  const list = { care: "care-mi.json", notices: "notices.json", homes: "homes-mi.json", contracts: "contracts-mi.json" };
  files["index.json"] = { made: retrieved, files: Object.fromEntries(Object.entries(list).map(([k, file]) => [k, { file, date: files[file].date, retrieved, state: "MI" }])) };
  return files;
}

// ───────── One answer for every request ─────────

const DETROIT = "/qvkbeam7Wirps6zC/arcgis/rest/services/";
/** What a request is for, in one word. */
export function named(url, p) {
  const h = url.hostname, path = url.pathname;
  if (h === "api.anthropic.com") return "claude";
  if (h === "api.openai.com") return "openai";
  if (h === "services2.arcgis.com" && path.startsWith(DETROIT)) {
    const [service, , table] = path.slice(DETROIT.length).split("/");
    if (service.startsWith("food_")) return p.get("outStatistics") ? "food-repeat" : `food-${table}`;
    return { bseed_building_permits: "permits", assessor_property_sales_view: "sales", Parcels_Current: p.get("groupByFieldsForStatistics") ? "neighbors" : "parcel", Commercial_Industrial_or_Institutional_Building_Footprints: "footprint", bseed_commercial_building_compliance: "compliance", OCP_Procurement_Contracts: "city-contracts", blight_tickets: "tickets" }[service] ?? service;
  }
  if (h === "services2.arcgis.com") return "structures";
  if (h === "gisservices.oakgov.com") return "oakland";
  if (h === "services.arcgis.com") return "hud";
  if (h === "geocoding.geo.census.gov") return "census";
  if (h === "api.usaspending.gov") return path.includes("/awards/") ? "award" : "contracts";
  if (h === "data.cms.gov") return "beds";
  if (h === "hydro.nationalmap.gov") return "water";
  if (h === "imagery.nationalmap.gov" || h === "basemap.nationalmap.gov") return "tile";
  return h;
}
const usual = {
  "food-repeat": (p) => foodTable(2, p), "food-0": (p) => foodTable(0, p), "food-1": (p) => foodTable(1, p), "food-2": (p) => foodTable(2, p),
  permits: () => rows(PERMITS), sales: () => rows(SALES), parcel: (p) => (p.get("where")?.includes("property_class IN") ? rows(parcels.parcel().map((f) => ({ ...f.attributes, zip_code: "48201" }))) : mine(parcels.parcel(), p)), footprint: (p) => mine(parcels.footprint(), p), compliance: (p) => mine(parcels.inspections(), p),
  "city-contracts": () => rows(CITY_CONTRACTS), tickets: (p) => rows(TICKETS.filter((t) => p.get("where").includes("NOT IN") !== (t.ordinance_law === "8-15-105"))),
  neighbors: () => rows([{ use_code_desc: "RESTAURANT", total: 3 }, { use_code_desc: "WAREHOUSE", total: 2 }]), water: () => rows([{ gnis_name: "Example Creek", ftype: 460, GNIS_NAME: "Example Creek", FTYPE: 460 }]),
  structures: () => ({ features: [], spatialReference: { wkid: 4326 } }), oakland: () => ({ features: [], spatialReference: { wkid: 4326 } }), hud: () => ({ features: [] }), beds: () => [],
  census: (p) => ({ result: { addressMatches: [{ matchedAddress: String(p.get("address")).toUpperCase().replace(/ AVENUE/, " AVE").replace(/, MI$/, ", MI, 48104").replace(/, MI (\d{5})$/, ", MI, $1"), coordinates: { x: -83.74, y: 42.28 } }] } }),
  contracts: (p, body) => ({ results: body.filters?.naics_codes ? AWARDS : [], page_metadata: { hasNext: false } }), award: (p, body, url) => detail(AWARDS.find((a) => url.pathname.includes(a.generated_internal_id)) ?? AWARDS[0]),
};
/** A small piece of white paper, so that a map has ground to show. */
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP49esXAAXgAu+YSct+AAAAAElFTkSuQmCC", "base64");
const OPEN = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, OPTIONS" };

/**
 * outside: for the browser's requests to other hosts. files: the app's own copies.
 * answers[name] = (params, body, url) => data replaces one of them. It may throw, or give { status } for an answer that fails.
 */
export function sources({ answers = {}, notices, made } = {}) {
  const asked = [], own = { ...answers };
  let cut = false;
  let files = copies({ notices, made });
  const outside = async (route, q) => {
    const url = new URL(q.url());
    // A file the page makes for itself. Safari's engine asks for those too.
    if (!/^https?:$/.test(url.protocol)) return route.continue();
    if (cut) return route.abort("internetdisconnected");
    const text = q.postData() ?? "", form = text && !text.startsWith("{") ? new URLSearchParams(text) : url.searchParams, body = text.startsWith("{") ? JSON.parse(text) : {};
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers: OPEN });
    const name = named(url, form);
    asked.push({ name, url: q.url(), body: text, headers: q.headers(), at: Date.now() });
    try {
      const said = own[name] ? await own[name](form, body, url, q) : name === "tile" ? null : usual[name] ? usual[name](form, body, url) : undefined;
      if (name === "tile" && !said) return await route.fulfill({ status: 200, contentType: "image/png", headers: OPEN, body: TILE });
      if (said === undefined) return await route.abort();
      if (said?.raw) return await route.fulfill({ status: 200, headers: OPEN, ...said.raw });
      if (said?.status) return await route.fulfill({ status: said.status, headers: OPEN, json: said.json ?? {} });
      if (name === "census") return await route.fulfill({ status: 200, contentType: "text/javascript", body: `${form.get("callback")}(${JSON.stringify(said)})` });
      return await route.fulfill({ status: 200, headers: OPEN, json: said });
    } catch {
      await route.abort().catch(() => {});
    }
  };
  return {
    asked,
    outside,
    /** No connection: nobody out there answers any more. */
    cut: (on) => (cut = on),
    /** Changes what one source says from now on. Without a function it is as usual again. */
    set: (name, how) => (how ? (own[name] = how) : delete own[name]),
    copies: (more) => (files = copies(more)),
    file: async (route) => {
      const f = files[new URL(route.request().url()).pathname.split("/").at(-1)];
      return f ? route.fulfill({ json: f }) : route.fulfill({ status: 404, body: "" });
    },
    /** How often these were asked. */
    count: (...names) => asked.filter((a) => names.includes(a.name)).length,
    paid: () => asked.filter((a) => a.name === "claude" || a.name === "openai"),
  };
}
export const FAILS = () => ({ status: 503 });
