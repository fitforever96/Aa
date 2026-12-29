/**
 * Canned replies for checking the test runner itself without spending anything.
 * A run that uses this file is always labeled SIMULATED and can never count as a live test.
 */
const GOOD = ["sk", "ant", "api03", "simulated"].join("-");
let n = 0;

/** The smallest answer that fits a schema: "" for text, 0 for numbers, the first choice, empty lists. */
function blank(sc, root = sc) {
  if (sc.$ref) return blank(sc.$ref.split("/").slice(1).reduce((o, k) => o[k], root), root);
  if (sc.const !== undefined) return sc.const;
  if (sc.enum) return sc.enum[0];
  // Some library versions describe the choices in words instead of enforcing them.
  const hint = sc.description?.match(/\benum: (\[[^\]]*\])/)?.[1] ?? sc.description?.match(/\bconst: ("[^"]*"|\d+)/)?.[1]?.replace(/^/, "[").concat("]");
  if (hint) return JSON.parse(hint)[0];
  if (sc.anyOf) return blank(sc.anyOf[0], root);
  if (sc.type === "object") return Object.fromEntries(Object.entries(sc.properties ?? {}).map(([k, v]) => [k, blank(v, root)]));
  if (sc.type === "array") return Array.from({ length: sc.minItems ?? 0 }, () => blank(sc.items, root));
  return sc.type === "string" ? "" : sc.type === "boolean" ? false : 0;
}
/** Lays the wanted values over the blank one, keeping only fields the schema really has. */
function over(base, want) {
  if (Array.isArray(want)) return want.map((w) => (w && typeof w === "object" ? over(base?.[0] ?? w, w) : w));
  if (want && typeof want === "object") return { ...base, ...Object.fromEntries(Object.entries(want).filter(([k]) => !base || k in base).map(([k, v]) => [k, over(base?.[k], v)])) };
  return want;
}

const station = (quantity) => ({ kind: "exterior_bait_station", name: "Exterior rodent bait station", quantity, location: "exterior" });
const para = (text) => ({ kind: "paragraph", priority: 1, text });
function answer(text) {
  const now = text.split("REQUEST NOW:").pop();
  const all = text;
  const story = (title, blocks) => ({ hero: { eyebrow: "RODENT CONTROL", title, subtitle: "Service proposal", tagline: "Inspect  |  Document", stats: [] }, blocks });
  if (/Harbor Point/.test(all)) {
    const price = Number(now.match(/\$([\d,]+) per visit/)?.[1]?.replace(",", "") ?? all.match(/"recurringPrice": (\d+)/)?.[1] ?? 500);
    const opening = /opening paragraph/i.test(now) ? "Rodents are active at your docks. This plan keeps watch there twice a month." : "Rodent activity was reported near the loading docks. This plan monitors that area twice a month.";
    return { reply: "Simulated reply.", customer: { name: "Harbor Point Logistics" }, site: { address: { line1: "", city: "Detroit", state: "MI", zip: "" }, propertyType: "Warehouse", model: "warehouse", findings: ["Rodent activity reported near the loading docks"] }, programs: [{ name: "Rodent Management", services: ["rodent"], frequency: "twice_monthly", devices: [station(120)], recurringPrice: price, recurringBasis: "per_visit" }], document: { length: "two_page" }, story: story("Harbor Point Logistics", [para(opening), para("Visit one checks 60 stations. Visit two checks the other 60, so every one of the 120 is seen once a month."), { kind: "scope", priority: 1, cards: [{ eyebrow: "Twice a month", title: "Station service", priceKey: "p0_recurring", priceSuffix: "per visit", bullets: ["Inspect 60 stations", "Document activity and access issues"] }] }]) };
  }
  if (/Lakeside/.test(all)) return { reply: "Simulated reply.", customer: { name: "Lakeside Demo Warehouse" }, site: { address: { line1: "", city: "Detroit", state: "MI", zip: "" }, propertyType: "Warehouse", model: "warehouse" }, programs: [{ name: "Exterior Station Installation", services: ["rodent"], frequency: "one_time", devices: [station(120)], initialPrice: 12000, recurringBasis: "per_visit" }], document: { length: /two pages/i.test(now) ? "two_page" : "one_page" }, story: story("Lakeside Demo Warehouse", [para("We will install 120 exterior bait stations around the building. The price covers all equipment and installation labor."), { kind: "scope", priority: 1, cards: [{ eyebrow: "One time", title: "Installation", priceKey: "p0_initial", priceSuffix: "total", bullets: ["Install 120 stations", "Secure and number each station"] }] }]) };
  return { reply: "Simulated reply.", customer: { name: /Northfield/.test(all) ? "Northfield Cold Storage" : "Cedar Falls Packaging" }, programs: [{ name: "Rodent service", services: ["rodent"], frequency: "monthly", devices: [station(84)], recurringPrice: 410, recurringBasis: "per_visit" }], story: story("Sample", [para("Mice were seen along the east wall.")]) };
}

export async function simulate(page, api) {
  await page.route(`${api}**`, async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "*", "request-id": `req_simulated_${++n}` };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const sent = req.headers();
    if ((sent["x-api-key"] ?? sent.authorization?.replace(/^Bearer /, "")) !== GOOD) return route.fulfill({ status: 401, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
    const body = JSON.parse(req.postData() ?? "{}");
    const schema = body.output_config?.format?.schema;
    const said = JSON.stringify(body.messages.at(-1)?.content ?? "").replace(/\\n/g, "\n").replace(/\\"/g, '"');
    const text = schema ? JSON.stringify(over(blank(schema), answer(said))) : body.tools ? "No lookup in a simulated run." : "ready";
    const message = { id: `msg_simulated_${n}`, type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } };
    if (!body.stream) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ ...message, content: [{ type: "text", text }], stop_reason: "end_turn" }) });
    const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    await new Promise((r) => setTimeout(r, 400));
    return route.fulfill({
      status: 200,
      headers: { ...cors, "content-type": "text/event-stream" },
      body: ev("message_start", { message }) + ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) + ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }) + ev("content_block_stop", { index: 0 }) + ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 500 } }) + ev("message_stop", {}),
    });
  });
}
