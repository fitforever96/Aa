import { renewals as search } from "../field/renewals.mjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FieldProblem } from "@/lib/field/problem";
import { food, national, property, renewals } from "@/lib/field/records";
import { askCensus, censusPage, readCensus } from "@/lib/field/records/census";
import { forgetCopies } from "@/lib/field/records/copies";
import { network } from "@/lib/field/records/request";
import { award, details, NOW, stand } from "./field-records";

afterEach(() => {
  vi.unstubAllGlobals();
  forgetCopies();
});

const problem = (p: Promise<unknown>) => p.then(() => "no error", (e: Error) => (e instanceof FieldProblem ? e.message : `${e.name}: not for the rep`));

describe("the one way out", () => {
  it("sends no credentials and no referrer, follows no redirect and adds no header of its own", async () => {
    const { fetchImpl, asked } = stand(() => ({ fine: true }));
    const net = network(["records.example"], { fetchImpl });
    const res = await net.fetch("https://records.example/list?x=1", { headers: { accept: "application/json", "user-agent": "me", cookie: "a=b", authorization: "secret" } });
    expect(await res.json()).toEqual({ fine: true });
    expect(asked[0].init).toMatchObject({ method: "GET", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
    expect(asked[0].init.headers).toEqual({ accept: "application/json" });
    expect(net.trouble).toBeUndefined();
  });

  it("goes only to the hosts it was made for", async () => {
    const { fetchImpl, asked } = stand(() => ({}));
    const net = network(["records.example"], { fetchImpl });
    for (const url of ["https://other.example/", "http://records.example/", "https://records.example.evil.example/", "https://me:pw@records.example/"]) await expect(net.fetch(url)).rejects.toThrow();
    expect(asked).toHaveLength(0);
  });

  it("stops an answer that is too large, in the middle", async () => {
    let sent = 0;
    const endless = () => new Response(new ReadableStream<Uint8Array>({ pull: (c) => void (sent++, c.enqueue(new Uint8Array(1000))) }));
    const net = network(["records.example"], { fetchImpl: stand(endless).fetchImpl }, { size: 5000 });
    await expect(net.fetch("https://records.example/")).rejects.toThrow("too large");
    expect(net.trouble).toBe("large");
    expect(sent).toBeLessThan(12);
  });

  it("gives up after its time, and takes everything with it when the rep cancels", async () => {
    const never = stand(({ init }) => new Promise((_, no) => init.signal?.addEventListener("abort", () => no(init.signal?.reason)))).fetchImpl;
    const slow = network(["records.example"], { fetchImpl: never }, { time: 20 });
    await expect(slow.fetch("https://records.example/")).rejects.toMatchObject({ name: "TimeoutError" });
    expect(slow.trouble).toBe("slow");
    const stop = new AbortController();
    const net = network(["records.example"], { fetchImpl: never, signal: stop.signal });
    const waiting = net.fetch("https://records.example/");
    stop.abort();
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
    expect(net.trouble).toBeUndefined();
  });
});

describe("what the rep reads when a source fails", () => {
  const ask = (reply: () => unknown) => problem(food({ query: "Birch Street Diner", days: 90 }, { fetchImpl: stand(reply).fetchImpl, now: NOW }));

  it("says which source, and that nothing was ruled out", async () => {
    expect(await ask(() => new Response("no", { status: 503 }))).toBe("Detroit's inspection service isn't answering right now. Nothing was found or ruled out. Try again later.");
    expect(await ask(() => new TypeError("Failed to fetch"))).toContain("isn't answering");
    expect(await ask(() => new Response("no", { status: 429 }))).toBe("Detroit's inspection service takes no more searches right now. Wait a minute and try again.");
    expect(await ask(() => new Response("<html>"))).toContain("isn't answering");
  });

  it("knows when the device itself is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(await ask(() => new TypeError("Failed to fetch"))).toBe("This device is offline. Connect to the internet and search again.");
  });

  it("passes on what is wrong with the question, before anything is asked", async () => {
    const { fetchImpl, asked } = stand(() => ({}));
    expect(await problem(food({ query: "a", days: 90 }, { fetchImpl }))).toContain("Use a business name");
    expect(await problem(renewals({ state: "ZZ", within: 90 }, { fetchImpl }))).toContain("Choose a US state");
    expect(await problem(property({ kind: "tickets", state: "OH" }, { fetchImpl }))).toBe("City tickets are published for Detroit only.");
    expect(asked).toHaveLength(0);
  });

  it("an empty answer is an answer", async () => {
    const empty = await food({ query: "Birch Street Diner", days: 90 }, { fetchImpl: stand(() => ({ features: [] })).fetchImpl, now: NOW });
    expect(empty).toMatchObject({ facilities: [], from: "live", checkedAt: "2027-01-04T15:00:00.000Z" });
  });

  it("cancelling is no error of the source", async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(food({ query: "Birch Street Diner", days: 90 }, { signal: stop.signal, fetchImpl: stand(() => ({})).fetchImpl })).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("an address in the United States", () => {
  const match = { matchedAddress: "100 BIRCH ST, EXAMPLE CITY, OH, 44101", coordinates: { x: -81.7, y: 41.5 } };
  const census = (...hits: unknown[]) => ({ result: { addressMatches: hits } });

  it("tells no match from no answer", async () => {
    const found = await national({ address: "1 Nowhere St, Example City, OH" }, { fetchImpl: stand(() => census()).fetchImpl });
    expect(found).toMatchObject({ site: null, warnings: [expect.stringContaining("No unique Census match")] });
    expect(await problem(national({ address: "100 Birch St, Example City, OH" }, { fetchImpl: stand(() => new Response("", { status: 500 })).fetchImpl }))).toContain("The Census address service isn't answering");
  });

  it("keeps the place when only the building is missing", async () => {
    const { fetchImpl } = stand(({ url }) => (url.hostname.includes("census") ? census(match) : new Response("", { status: 500 })));
    const { site, warnings } = await national({ address: "100 Birch St, Example City, OH 44101" }, { fetchImpl });
    expect(site).toMatchObject({ lat: 41.5, lon: -81.7, footprints: [] });
    expect(warnings.join(" ")).toContain("USA Structures was unavailable");
  });

  it("the frame may run one script and talk to the Census, and nothing in an address breaks out of it", () => {
    const page = censusPage('https://geocoding.geo.census.gov/x?address=</script><script>alert(1)', "nonce1", "https://app.example");
    expect(page).toContain("default-src 'none'; script-src 'nonce-nonce1' https://geocoding.geo.census.gov");
    expect(page.match(/<\/script>/g)).toHaveLength(1);
    expect(page).toContain('"https://app.example"');
  });

  it("takes only the known values out of an answer, and only from its own frame", () => {
    const text = (found: unknown, id = "n") => JSON.stringify({ id, found });
    expect(readCensus(text(census({ ...match, extra: "x", coordinates: { x: 1, y: 2, z: 3 } })), "n")).toEqual(census({ matchedAddress: match.matchedAddress, coordinates: { x: 1, y: 2 } }));
    for (const bad of [text(census(match), "other"), text(null), text({ result: { addressMatches: "x" } }), text(census({ matchedAddress: 5 })), text(census({ matchedAddress: "x", coordinates: { x: "1", y: 2 } })), "no json", { id: "n" }, "x".repeat(300_000)]) expect(readCensus(bad, "n")).toBeUndefined();
  });

  it("listens to nobody else, and leaves nothing behind", async () => {
    const listeners = new Set<(e: unknown) => void>();
    const frames: { attributes: Record<string, string>; srcdoc: string; contentWindow: object; removed: boolean }[] = [];
    vi.stubGlobal("location", { origin: "https://app.example" });
    vi.stubGlobal("window", { addEventListener: (_: string, f: (e: unknown) => void) => listeners.add(f), removeEventListener: (_: string, f: (e: unknown) => void) => listeners.delete(f) });
    vi.stubGlobal("document", {
      body: { append: () => {} },
      createElement: () => {
        const frame = { attributes: {} as Record<string, string>, srcdoc: "", contentWindow: {}, removed: false, style: {}, setAttribute(k: string, v: string) { this.attributes[k] = v; }, remove() { this.removed = true; } };
        frames.push(frame);
        return frame;
      },
    });
    const say = (e: object) => [...listeners].forEach((f) => f(e));
    const id = () => /id:"(\w+)"/.exec(frames.at(-1)!.srcdoc)![1];
    let settled = false;
    const waiting = askCensus("100 Birch St, Example City, OH", undefined).finally(() => (settled = true));
    expect(frames[0].attributes.sandbox).toBe("allow-scripts");
    const answer = JSON.stringify({ id: id(), found: census(match) });
    say({ origin: "null", source: {}, data: answer });
    say({ origin: "https://app.example", source: frames[0].contentWindow, data: answer });
    await Promise.resolve();
    expect(settled).toBe(false);
    say({ origin: "null", source: frames[0].contentWindow, data: answer });
    expect((await waiting).result.addressMatches[0].matchedAddress).toBe(match.matchedAddress);
    expect([frames[0].removed, listeners.size]).toEqual([true, 0]);
    const stop = new AbortController();
    const cancelled = askCensus("100 Birch St, Example City, OH", stop.signal);
    stop.abort();
    await expect(cancelled).rejects.toMatchObject({ name: "AbortError" });
    expect([frames[1].removed, listeners.size]).toEqual([true, 0]);
  });
});

describe("contracts that end soon", () => {
  /** Answers the three federal lists, the awards and Detroit's list. */
  const source = (x: { industry?: unknown[]; service?: unknown[]; words?: unknown[]; awards?: Record<string, unknown>; city?: unknown[] } = {}) =>
    stand(({ url, body }) => {
      if (url.hostname === "services2.arcgis.com") return { features: (x.city ?? []).map((attributes) => ({ attributes })) };
      if (url.pathname.endsWith("spending_by_award/")) {
        const f = body.filters as Record<string, unknown>;
        const results = f.naics_codes ? x.industry : f.keywords ? x.words : x.service;
        return { results: results ?? [], page_metadata: { hasNext: false } };
      }
      const id = decodeURIComponent(url.pathname.split("/").at(-2)!);
      return x.awards?.[id] ?? new Response("", { status: 404 });
    });
  const one = award();
  const awards = (row: ReturnType<typeof award>, ...more: Parameters<typeof details> extends [unknown, ...infer R] ? R : never) => ({ [row.generated_internal_id]: details(row, ...more) });

  it("says in plain words how a contract was bid", async () => {
    const said = async (term: string | null) => {
      const file = details(one) as { latest_transaction_contract_data: object };
      const { fetchImpl } = source({ service: [one], awards: { [one.generated_internal_id]: { ...file, latest_transaction_contract_data: { ...file.latest_transaction_contract_data, extent_competed_description: term } } } });
      return (await renewals({ state: "mi", within: 30 }, { fetchImpl, now: NOW })).contracts[0].competed;
    };
    const plain: [string | null, string][] = [
      ["FULL AND OPEN COMPETITION", "Open competition"],
      ["FULL AND OPEN COMPETITION AFTER EXCLUSION OF SOURCES", "Competition among the businesses it was reserved for"],
      ["COMPETED UNDER SAP", "Competition, by the short procedure for smaller purchases"],
      ["NOT COMPETED", "Without competition"],
      ["NOT COMPETED UNDER SAP", "Without competition"],
      ["NON-COMPETITIVE DELIVERY ORDER", "Without competition"],
      ["NOT AVAILABLE FOR COMPETITION", "Not open to competition"],
      ["FOLLOW ON TO COMPETED ACTION", "Follow-on to a contract that was won in competition"],
      ["COMPETITIVE DELIVERY ORDER", "Competition among the holders of a larger contract"],
      ["A NEW TERM", "A new term"],
      [null, ""],
    ];
    for (const [term, words] of plain) expect([term, (await said(term)) ?? ""]).toEqual([term, words]);
  });

  it("shows who holds it, for whom, until when, who may bid and how many did", async () => {
    const { fetchImpl, asked } = source({ industry: [one], service: [one], awards: awards(one) });
    const { contracts, ...rest } = await renewals({ state: "mi", city: "Ann Arbor", within: 30 }, { fetchImpl, now: NOW });
    expect(contracts).toHaveLength(1);
    expect(contracts[0]).toMatchObject({ level: "federal", number: "BIRCH1", incumbent: "MERIDIAN WORKS LLC", scope: "PEST CONTROL SERVICES", office: "NETWORK OFFICE 10", site: "506-ANN ARBOR", start: "2024-02-01", end: "2027-01-31", endWithOptions: "2029-01-31", amount: 42000, amountWithOptions: 70000, setAside: "Small business", competed: "Competition, by the short procedure for smaller purchases", offers: 3, solicitation: "BIRCHQ1", complete: true });
    expect(contracts[0].source).toEqual({ title: "USAspending.gov · Contract BIRCH1", url: "https://www.usaspending.gov/award/CONT_AWD_BIRCH1_3600_-NONE-_-NONE-/", date: "2026-11-02" });
    expect(contracts[0].notes.join(" ")).toContain("reserved: Small business");
    expect(rest).toMatchObject({ from: "live", partial: false, checkedAt: "2027-01-04T15:00:00.000Z" });
    expect(rest.warnings[0]).toContain("doesn’t prove that the work will be bid again");
    expect(JSON.stringify(contracts)).not.toContain("PRIVATE");
    expect(asked.filter((a) => a.url.pathname.endsWith("spending_by_award/"))).toHaveLength(3);
    expect(asked.find((a) => a.url.pathname.endsWith("spending_by_award/"))!.body).toMatchObject({ sort: "End Date", order: "desc", filters: { place_of_performance_locations: [{ country: "USA", state: "MI" }] } });
  });

  it("keeps to the window, and the later end counts when a contract was extended", async () => {
    const late = award({ generated_internal_id: "CONT_AWD_LATE_1_-NONE-_-NONE-", "Award ID": "LATE", "End Date": "2027-06-30" });
    const { fetchImpl } = source({ industry: [late, one], awards: { ...awards(one, { period_of_performance: { start_date: "2024-02-01", end_date: "2027-02-28", potential_end_date: "2027-02-28 00:00:00" } }), ...awards(late) } });
    expect((await renewals({ state: "MI", within: 30 }, { fetchImpl, now: NOW })).contracts).toEqual([]);
    const { contracts } = await renewals({ state: "MI", within: 90 }, { fetchImpl, now: NOW });
    expect(contracts.map((c) => [c.number, c.end, c.endWithOptions])).toEqual([["BIRCH1", "2027-02-28", undefined]]);
    expect((await renewals({ state: "MI", within: 180 }, { fetchImpl, now: NOW })).contracts.map((c) => c.number)).toEqual(["BIRCH1", "LATE"]);
  });

  it("reads the scope: goods, other work under the pest code, and packages that include pest control", async () => {
    const id = (n: string) => ({ generated_internal_id: `CONT_AWD_${n}_1_-NONE-_-NONE-`, "Award ID": n });
    const { fetchImpl } = source({
      service: [award({ ...id("CLEAN"), Description: "JANITORIAL SERVICES" })],
      words: [award({ ...id("PACK"), Description: "CUSTODIAL, GROUNDS MAINTENANCE AND PEST CONTROL", NAICS: { code: "561210" }, PSC: { code: "S201" } }), award({ ...id("SOFT"), Description: "SOFTWARE LICENSE", NAICS: { code: "541519" }, PSC: { code: "DA10" } })],
    });
    const { contracts } = await renewals({ state: "MI", within: 90 }, { fetchImpl, now: NOW });
    expect(contracts.map((c) => [c.number, c.match, c.notes[0]])).toEqual([
      ["CLEAN", "code", expect.stringContaining("names other work")],
      ["PACK", "words", expect.stringContaining("one part of a larger package")],
    ]);
  });

  it("names a newer contract for the same place, and what ran out without one", async () => {
    const next = award({ generated_internal_id: "CONT_AWD_NEXT_1_-NONE-_-NONE-", "Award ID": "NEXT", "Recipient Name": "HARBOR SERVICES INC", "Start Date": "2027-02-01", "End Date": "2028-01-31" });
    const over = award({ generated_internal_id: "CONT_AWD_OVER_1_-NONE-_-NONE-", "Award ID": "OVER", "End Date": "2026-12-15" }, { city_name: "SAGINAW", zip5: "48601" });
    const { contracts, ended } = await renewals({ state: "MI", within: 90 }, { fetchImpl: source({ industry: [next, one, over] }).fetchImpl, now: NOW });
    expect(contracts[0].successor).toMatchObject({ number: "NEXT", incumbent: "HARBOR SERVICES INC", start: "2027-02-01" });
    expect(ended.map((c) => c.number)).toEqual(["OVER"]);
    expect(ended[0].notes[0]).toContain("has ended, and no newer one was found");
  });

  const city = { number: "6000001", supplier: "HARBOR SERVICES INC", description: "AMEND 2- 90- day extension GSD -To provide pest control services", status: "Open", start_date: Date.parse("2024-10-22"), end_date: Date.parse("2027-01-19"), amount: 163000, contract_link: "https://detroitmi.gov/files/Agreement_6000001.pdf", po_type: "CONTRACT" };

  it("adds the City of Detroit for Michigan, with its words and its exact end", async () => {
    const { fetchImpl, asked } = source({ city: [city, { ...city, number: "6000002", description: "Office chairs", supplier: "CHAIRS INC" }] });
    const { contracts, warnings } = await renewals({ state: "MI", within: 30 }, { fetchImpl, now: NOW });
    expect(contracts).toHaveLength(1);
    expect(contracts[0]).toMatchObject({ level: "city", agency: "City of Detroit", office: "General Services Department", end: "2027-01-19", scope: city.description, amount: 163000, document: { url: city.contract_link } });
    expect(contracts[0].notes[0]).toContain("writes that this contract was extended");
    expect(contracts[0].source.url).toContain("number%3D%276000001%27");
    expect(warnings[0]).toMatch(/City of Detroit.*doesn’t prove/);
    const where = asked.find((a) => a.url.hostname === "services2.arcgis.com")!.url.searchParams;
    expect(where.get("outFields")).not.toMatch(/addr/i);
    await renewals({ state: "OH", within: 30 }, { fetchImpl: source().fetchImpl, now: NOW });
    const other = source({ city: [city] });
    expect((await renewals({ state: "MI", city: "Saginaw", within: 30 }, { fetchImpl: other.fetchImpl, now: NOW })).contracts).toEqual([]);
    expect(other.asked.some((a) => a.url.hostname === "services2.arcgis.com")).toBe(false);
  });

  it("says what is missing when one list fails, and fails only when all do", async () => {
    const federalDown = stand(({ url }) => (url.hostname === "services2.arcgis.com" ? { features: [{ attributes: city }] } : new Response("", { status: 503 })));
    const half = await renewals({ state: "MI", within: 30 }, { fetchImpl: federalDown.fetchImpl, now: NOW });
    expect([half.contracts.length, half.partial]).toEqual([1, true]);
    expect(half.warnings.join(" ")).toContain("no federal contract is shown");
    const cityDown = stand(({ url, body }) => (url.hostname === "services2.arcgis.com" ? new Response("", { status: 503 }) : url.pathname.endsWith("spending_by_award/") ? { results: (body.filters as object & { naics_codes?: unknown }).naics_codes ? [one] : [], page_metadata: {} } : details(one)));
    const other = await renewals({ state: "MI", within: 30 }, { fetchImpl: cityDown.fetchImpl, now: NOW });
    expect(other.warnings.join(" ")).toContain("Detroit’s contract list didn’t answer");
    expect(other.partial).toBe(true);
    expect(await problem(renewals({ state: "OH", within: 30 }, { fetchImpl: federalDown.fetchImpl, now: NOW }))).toContain("USAspending.gov isn't answering");
  });

  it("shows the city's contracts from the dated copy when its list is silent, and never hides that", async () => {
    const down = stand(({ url, body }) => (url.hostname === "services2.arcgis.com" ? new Response("", { status: 503 }) : url.pathname.endsWith("spending_by_award/") ? { results: (body.filters as object & { naics_codes?: unknown }).naics_codes ? [one] : [], page_metadata: {} } : details(one)));
    const state = { form: 1, state: "MI", retrieved: "2026-12-30T10:00:00.000Z", covers: "", counts: {}, rows: [], date: "2026-12-30", source: { title: "Department", url: "https://www.michigan.gov/" }, city: { date: "2026-12-30", rows: [city, { ...city, number: "6000003", end_date: Date.parse("2026-01-19") }] } };
    const { contracts, warnings, partial } = await search({ state: "MI", within: 30 }, { fetchImpl: down.fetchImpl, now: NOW, state });
    expect(contracts.find((c) => c.level === "city")).toMatchObject({ number: "6000001", end: "2027-01-19", asOf: "2026-12-30", source: { date: "2026-12-30" } });
    expect(warnings.join(" ")).toContain("The city’s contracts are from a copy of 2026-12-30");
    expect(partial).toBe(false);
    // The live list goes first, and then no row speaks of a copy.
    const up = await search({ state: "MI", within: 30 }, { fetchImpl: source({ city: [city] }).fetchImpl, now: NOW, state });
    expect(up.contracts.map((c) => c.asOf)).toEqual([undefined]);
    expect(up.warnings.join(" ")).not.toContain("a copy of 2026-12-30");
  });

  it("opens at most twenty awards and says so", async () => {
    const many = Array.from({ length: 30 }, (_, i) => award({ generated_internal_id: `CONT_AWD_N${i}_1_-NONE-_-NONE-`, "Award ID": `N${i}` }));
    const { fetchImpl, asked } = source({ industry: many });
    const { contracts, warnings } = await renewals({ state: "TX", within: 90 }, { fetchImpl: source({ industry: many.map((m) => ({ ...m, "Primary Place of Performance": { ...m["Primary Place of Performance"], state_code: "TX" } })) }).fetchImpl, now: NOW });
    expect(contracts).toHaveLength(30);
    expect(warnings.join(" ")).toContain("shown for the 20 contracts that end first");
    await renewals({ state: "MI", within: 90 }, { fetchImpl, now: NOW });
    expect(asked.filter((a) => a.url.pathname.includes("/awards/"))).toHaveLength(20);
  });
});

describe("buildings", () => {
  const community = (over: Record<string, unknown> = {}) => ({ PROPERTY_ID: "800000001", PROPERTY_NAME_TEXT: "BIRCH STREET APTS", STD_ADDR: "100 Birch St      ", STD_CITY: "Detroit    ", STD_ZIP5: "48201", TOTAL_UNIT_COUNT: 120, PROPERTY_ON_SITE_PHONE_NUMBER: "313-555-0100", CLIENT_GROUP_NAME: "Family", REAC_LAST_INSPECTION_SCORE: "51c*", REAC_LAST_INSPECTION_DATE: Date.parse("2026-09-01"), MGMT_AGENT_ORG_NAME: "Meridian Management, Inc.", MGMT_CONTACT_MAIN_PHN_NBR: "313) 555-0111 ext 2", IS_NURSING_HOME_IND: "N", LAST_UPDT_DTTM: Date.parse("2026-12-01"), LAT: 42.35, LON: -83.05, ...over });
  const features = (rows: object[]) => ({ features: rows.map((attributes) => ({ attributes })) });

  it("apartments: units, the last score and who manages how many of them", async () => {
    const { fetchImpl, asked } = stand(() => features([community({ PROPERTY_ID: "800000002", PROPERTY_NAME_TEXT: "HARBOR HOUSE", REAC_LAST_INSPECTION_SCORE: "88", MGMT_AGENT_ORG_NAME: "MERIDIAN MANAGEMENT INC" }), community({ PROPERTY_ID: "800000003", REAC_LAST_INSPECTION_SCORE: null, MGMT_AGENT_ORG_NAME: null }), community(), community({ PROPERTY_ID: "800000004", IS_NURSING_HOME_IND: "Y" })]));
    const { facilities, found, from } = await property({ kind: "housing", state: "MI" }, { fetchImpl, now: NOW });
    expect([found, from]).toEqual([3, "live"]);
    expect(facilities.map((f) => f.score)).toEqual([51, 88, undefined]);
    expect(facilities[0]).toMatchObject({ name: "Birch Street Apts", address: "100 Birch St, Detroit, MI 48201", units: 120, phone: "313-555-0100", manager: { name: "Meridian Management, Inc.", phone: "313-555-0111", sites: 2 }, scoreDate: "2026-09-01" });
    expect(facilities[0].records[0]).toMatchObject({ relevance: "context", status: "Below the passing score of 60" });
    expect(facilities[2].records).toEqual([]);
    expect(asked[0].init.method).toBe("POST");
    expect(String(asked[0].body.outFields)).not.toMatch(/CONTACT_FULL_NAME|EMAIL|INDV/);
    expect((await property({ kind: "housing", state: "MI", name: "meridian management" }, { fetchImpl, now: NOW })).found).toBe(2);
  });

  const ticket = (over: Record<string, unknown> = {}) => ({ ticket_id: 1, ordinance_law: "42-2-97(b)", ordinance_description: "Allowing bulk solid waste to lie or accumulate", disposition: "Responsible by Default", ticket_issued_date: "2026-12-10", hearing_date: "2026-12-28", amt_fine: 200, amt_judgment: 250, payment_status: "NO PAYMENT APPLIED", parcel_id: "01000001.", latitude: 42.35, longitude: -83.05, ...over });
  const parcel = (over: Record<string, unknown> = {}) => ({ parcel_number: "01000001.", address: "100 W BIRCH", zip_code: "48201", use_code_desc: "APT-WALK UP", total_floor_area: 9000, num_bldgs: 1, ...over });
  const city = (tickets: object[], parcels: object[] = [parcel()]) => stand(({ url, body }) => (url.pathname.includes("blight_tickets") ? features(String(body.where).includes("NOT IN") ? tickets.filter((t) => (t as { ordinance_law: string }).ordinance_law !== "8-15-105") : tickets.filter((t) => (t as { ordinance_law: string }).ordinance_law === "8-15-105")) : features(parcels)));

  it("tickets: the building, the rule, the decision and the money, and never a name", async () => {
    const { fetchImpl, asked } = city([ticket(), ticket({ ticket_id: 2, ordinance_law: "8-15-105", ordinance_description: "Rodent harborage", ticket_issued_date: "2026-11-01", disposition: "Responsible by Determination", payment_status: "PAID IN FULL" }), ticket({ ticket_id: 3, disposition: "Not responsible by City Dismissal", payment_status: "NO PAYMENT DUE" }), ticket({ ticket_id: 4, disposition: null, hearing_date: "2027-01-14" })]);
    const { facilities } = await property({ kind: "tickets", state: "MI", days: 90 }, { fetchImpl, now: NOW });
    expect(facilities).toHaveLength(1);
    expect(facilities[0]).toMatchObject({ name: "Apartment building, 100 W Birch", address: "100 W Birch, Detroit, MI 48201", floorArea: 9000, facilityType: "Apartment building" });
    const said = Object.fromEntries(facilities[0].records.map((r) => [r.id.split("-").pop(), r]));
    expect(said[1]).toMatchObject({ relevance: "related", amount: 250, fine: 200, status: "Found responsible because nobody answered the ticket. Fine $200, with fees $250. Nothing paid yet." });
    expect(said[2]).toMatchObject({ relevance: "direct", paid: true, status: expect.stringMatching(/^Paid in full\./) });
    expect(said[3]).toMatchObject({ relevance: "context", dismissed: true, status: "Dismissed. Nothing is owed." });
    expect(said[4].status).toBe("No decision yet. The hearing is on 2027-01-14. The ticket asks for $200.");
    for (const a of asked) expect(`${a.body.outFields} ${a.body.where}`).not.toMatch(/owner|taxpayer|inspector/i);
  });

  it("private houses, vacant lots, wrong dates and dismissed tickets are no lead", async () => {
    const home = city([ticket()], [parcel({ use_code_desc: "SINGLE FAMILY" })]);
    expect((await property({ kind: "tickets", state: "MI" }, { fetchImpl: home.fetchImpl, now: NOW })).facilities).toEqual([]);
    expect(String(home.asked.find((a) => a.url.pathname.includes("Parcels"))!.body.where)).toContain("property_class IN ('201','207','301','307') AND num_bldgs > 0");
    for (const t of [ticket({ ticket_issued_date: "2027-10-27" }), ticket({ disposition: "Not responsible by Determination" }), ticket({ parcel_id: "unknown" })]) expect((await property({ kind: "tickets", state: "MI" }, { fetchImpl: city([t], t.parcel_id === "unknown" ? [] : [parcel()]).fetchImpl, now: NOW })).facilities).toEqual([]);
    // Asked for by its address, a dismissed one is shown for what it is.
    const named = await property({ kind: "tickets", state: "MI", name: "100 W Birch St", days: 365 }, { fetchImpl: city([ticket({ disposition: "Not responsible by Determination" })]).fetchImpl, now: NOW });
    expect(named.facilities[0].records[0].status).toMatch(/^Dismissed\./);
  });

  it("a quote in a name stays a name", async () => {
    const { fetchImpl, asked } = city([]);
    await property({ kind: "tickets", state: "MI", name: "O'Birch" }, { fetchImpl, now: NOW });
    expect(String(asked[0].body.where)).toContain("LIKE '%O%BIRCH%'");
    expect(await problem(property({ kind: "tickets", state: "MI", name: "x; drop" }, { fetchImpl }))).toContain("Choose a US state");
  });
});
