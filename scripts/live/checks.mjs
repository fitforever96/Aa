/**
 * Independent checks. They read the saved job and the text of the downloaded PDF and share no code
 * with the app, so the app cannot approve its own mistakes.
 */
const cents = (s) => Math.round(Number(s.replace(/[$,\s]/g, "")) * 100);
export const amountsIn = (text) => [...text.matchAll(/\$\s?\d[\d,]*(?:\.\d{2})?/g)].map((m) => cents(m[0]));
const uniq = (a) => [...new Set(a)];
const usd = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0 })}`;
export const sentences = (text) => text.split(/(?<=[.!?])\s+(?=[A-Z0-9])|\s*[•|]\s*|\n+/).map((s) => s.trim()).filter(Boolean);
/** Statements that rule something out ("No interior service") are not promises of it. */
const negative = /\b(?:no|not|none|without|exclud\w*|never|separate(?:ly)?|outside (?:the|this)|isn['’]t|aren['’]t|does ?n['’]t|won['’]t|nothing)\b/i;
const promised = (text, re) => sentences(text).filter((s) => re.test(s) && !negative.test(s));

const FILLER = /\b(?:cutting[- ]edge|world[- ]class|best[- ]in[- ]class|state[- ]of[- ]the[- ]art|seamless(?:ly)?|synerg\w+|unparalleled|unmatched|game[- ]chang\w+|robust solution|leverag\w+|holistic|tailored solutions?|peace of mind|industry[- ]leading|in today['’]s|rest assured|look no further|second to none|elevate your|empower\w*|delve|testament to)\b/i;
const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";

const add = (out, id, label, ok, detail = "") => out.push({ id, label, status: ok ? "pass" : "fail", detail: String(detail).slice(0, 400) });

/**
 * What one service costs when the rep entered a time or doors instead of a price, worked out here again.
 * The app stores the entries and not the result, so its own sum is checked and not repeated.
 */
function entered(p, x) {
  const l = x.labor;
  if (!l || l.offered) return null;
  const rate = l.rateCents ?? p.laborRateOverrideCents ?? p.customer?.laborRateOverrideCents ?? p.assumptions?.laborRateCentsPerHour;
  const hourly = (minutes) => Math.round((rate * minutes) / 60);
  const mode = l.mode ?? (l.minutes != null ? "hourly" : p.property?.model === "multifamily" && x.chargeType === "recurring" ? "doors" : "hourly");
  if (mode !== "doors") return l.minutes == null || mode === "fixed" ? null : hourly(l.minutes);
  if (x.apartmentsPerVisit == null) return null;
  const a = l.areas ?? { list: [] };
  const minutes = !a.list.length || a.free ? 0 : a.by === "each" ? a.list.reduce((n, k) => n + (a.each?.[k] ?? NaN), 0) : a.minutes;
  return minutes == null || Number.isNaN(minutes) ? null : x.apartmentsPerVisit * l.doorCents + hourly(minutes);
}
const priceOf = (p, x) => x.pricing?.recurringOverride?.cents ?? (x.chargeType === "recurring" ? entered(p, x) : null);
/** The initial service as a multiple of that, when no amount was agreed for it. */
function firstOf(p, x) {
  const { initialOverride, initialTimes, recurringOverride } = x.pricing ?? {};
  const price = priceOf(p, x);
  if (initialOverride || !initialTimes || x.chargeType !== "recurring" || price == null || recurringOverride?.basis === "month" || recurringOverride?.included) return null;
  return Math.round(initialTimes.times * price);
}

/** Which facts a job holds, in one comparable shape. Used to prove an edit left the rest alone. */
export function factsOf(p) {
  return {
    customer: p.customer?.name || p.property?.name || "",
    months: p.programs?.map((x) => x.termMonths ?? p.document?.options?.contractMonths ?? null),
    squareFeet: p.property?.squareFeet ?? null,
    programs: (p.programs ?? []).map((x) => ({
      frequency: x.frequency?.kind,
      every: x.frequency?.customPerMonth ?? x.frequency?.customVisitsPerYear ?? null,
      type: x.chargeType,
      billing: x.billing?.method,
      price: priceOf(p, x),
      initial: x.pricing?.initialOverride?.cents ?? (x.chargeType === "one_time" ? entered(p, x) : firstOf(p, x)),
      ...(x.labor ? { time: x.labor.minutes, doors: x.apartmentsPerVisit ?? null, areas: x.labor.areas?.list ?? [], areaTime: x.labor.areas?.minutes ?? null, times: x.pricing?.initialOverride ? null : (x.pricing?.initialTimes?.times ?? null) } : {}),
      charges: [...(x.pricing?.additionalInitial ?? []), ...(x.pricing?.additionalRecurring ?? [])].filter((c) => c.approved).map((c) => [c.label, c.amountCents]),
      devices: (x.equipment ?? []).filter((e) => e.quantity > 0).map((e) => [e.location, e.quantity, Math.round(e.quantity * (e.servicedFraction ?? 1)), e.unitPriceCents ?? null]),
    })),
  };
}
export function changedFacts(before, after) {
  const out = [];
  const walk = (a, b, path) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    if (a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) for (const k of uniq([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], path ? `${path}.${k}` : k);
    else out.push(`${path}: ${JSON.stringify(a)} became ${JSON.stringify(b)}`);
  };
  walk(before, after, "");
  return out;
}

export function checkJob(p, x) {
  const out = [];
  const f = factsOf(p);
  if (x.customer) add(out, "job_customer", "Customer name", f.customer.includes(x.customer), f.customer);
  if (x.charges) {
    // Every charge the job holds, whatever Claude called the service it belongs to.
    const all = p.programs ?? [], line = (l) => l.amountCents ?? 0, list = (a) => a.slice().sort().map((v) => (typeof v === "number" ? usd(v) : v)).join(", ") || "none";
    // "Three new lights at $620 each" can also stand on the devices themselves.
    const each = (p.terms ?? []).filter((t) => t.kind === "price" && t.phase === "equipment" && t.text === "each" && t.state === "confirmed");
    const byPiece = (q) => (each.some((t) => !t.programId || t.programId === q.id) ? (q.equipment ?? []).filter((e) => e.billable && e.unitPriceCents > 0).map((e) => e.quantity * e.unitPriceCents) : []);
    const per = all.map((q) => [priceOf(p, q) ?? 0, q.billing?.method === "fixed_monthly" ? "month" : "visit"]).filter(([c]) => c > 0).map(([c, u]) => `${usd(c)} per ${u}`);
    const once = all.flatMap((q) => [...(q.pricing?.initialOverride?.cents ? [q.pricing.initialOverride.cents] : []), ...(firstOf(p, q) ? [firstOf(p, q)] : []), ...(q.pricing?.additionalInitial ?? []).filter((l) => l.approved).map(line), ...byPiece(q)]).filter((c) => c > 0);
    const options = (p.specialtyItems ?? []).map((o) => o.priceCents ?? 0);
    const same = (id, label, got, want) => add(out, id, `${label}: ${list(want)}`, list(got) === list(want), list(got));
    same("job_recurring", "Recurring prices", per, x.charges.recurring ?? []);
    same("job_one_time", "One-time charges", once, x.charges.once ?? []);
    same("job_options", "Optional work, kept apart from the job", options, x.charges.options ?? []);
  }
  if (x.schedules) {
    // Work that is done once can be a charge or a service of its own. Both are right.
    const got = f.programs.map((q) => (q.every ? `${q.every > 12 ? q.every / 12 : q.every} a month` : q.frequency)).filter((k) => k !== "one_time" || x.schedules.includes(k) || !x.charges?.once?.length);
    add(out, "job_schedules", `Schedules: ${x.schedules.join(", ")}`, got.slice().sort().join() === x.schedules.slice().sort().join(), got.join(", "));
  }
  for (const [place, want] of Object.entries(x.counts ?? {})) {
    const got = f.programs.flatMap((q) => q.devices).filter((r) => r[0] === place).reduce((s, r) => s + r[1], 0);
    add(out, `job_${place}`, `${want} ${place} devices`, got === want, `${got} found`);
  }
  if (x.programs) add(out, "job_programs", `${x.programs} separate services`, f.programs.length === x.programs, `${f.programs.length} found`);
  else if (!x.anyPrograms) add(out, "job_programs", "One service, nothing added", f.programs.length === 1, `${f.programs.length} found`);
  const one = f.programs[0] ?? {};
  if (x.frequency === "custom") add(out, "job_frequency", `${x.perMonth} visits a month`, one.every === x.perMonth || one.every === x.perMonth * 12, `${one.frequency} ${one.every}`);
  else if (x.frequency) add(out, "job_frequency", `Schedule is ${x.frequency.replace("_", " ")}`, one.frequency === x.frequency, one.frequency);
  if (x.months) add(out, "job_term", `${x.months} month term`, f.months.every((m) => m === x.months), f.months.join(", "));
  if (x.once) {
    add(out, "job_once", "Billed once, no recurring service", f.programs.every((q) => q.type === "one_time" && q.billing === "one_time" && q.price == null), `${one.type}, ${one.billing}, recurring ${one.price}`);
    add(out, "job_price", `Project price ${usd(x.project)}`, one.initial === x.project, one.initial == null ? "none" : usd(one.initial));
  } else if (x.recurring) {
    add(out, "job_price", `Price ${usd(x.recurring)} per ${x.unit}`, one.price === x.recurring && one.billing === (x.unit === "visit" ? "per_visit" : "fixed_monthly"), `${one.price == null ? "none" : usd(one.price)} ${one.billing}`);
    if (x.setup === false) add(out, "job_setup", "No setup charge", one.initial === 0, one.initial == null ? "calculated, not zero" : usd(one.initial));
  }
  for (const w of x.prices ?? []) {
    const q = (p.programs ?? []).find((r) => w.match.test(r.name));
    const got = q?.pricing?.recurringOverride?.cents;
    add(out, `job_price_${w.cents}`, `${w.match.source}: ${usd(w.cents)} per ${w.unit}`, got === w.cents && q.billing.method === (w.unit === "month" ? "fixed_monthly" : "per_visit"), q ? `${q.name}: ${got == null ? "none" : usd(got)} ${q.billing.method}` : "service not found");
  }
  if (x.equipmentOnce) {
    const all = f.programs.flatMap((q) => q.charges.map((c) => c[1]).concat(q.initial ? [q.initial] : []));
    add(out, "job_equipment", `Equipment ${usd(x.equipmentOnce)} billed once`, all.filter((c) => c === x.equipmentOnce).length === 1 && all.every((c) => c === x.equipmentOnce || c === 0), all.map(usd).join(", ") || "none");
  }
  if (x.devices) {
    const rows = f.programs.flatMap((q) => q.devices);
    const ext = rows.filter((r) => r[0] === "exterior").reduce((s, r) => s + r[1], 0);
    const per = rows.filter((r) => r[0] === "exterior").reduce((s, r) => s + r[2], 0);
    add(out, "job_devices", `${x.devices.total} exterior stations`, ext === x.devices.total, `${ext} found`);
    if (x.devices.perVisit) add(out, "job_per_visit", `${x.devices.perVisit} stations per visit`, per === x.devices.perVisit, `${per} found`);
    if (!x.counts?.interior) add(out, "job_interior", "No interior devices", !rows.some((r) => r[0] === "interior"), rows.filter((r) => r[0] === "interior").map((r) => `${r[1]} interior`).join(", ") || "none");
  }
  if (x.squareFeet === false) add(out, "job_size", "No assumed building size", f.squareFeet == null, f.squareFeet ?? "none");
  return out;
}

export function checkPdf(text, pages, x) {
  const out = [];
  const t = text.replace(/\s+/g, " ");
  // A landscape page holds about two thirds of a portrait one, so the same text needs more of them.
  const lying = (pages[0]?.size?.[0] ?? 0) > (pages[0]?.size?.[1] ?? 0);
  const [least, most] = Array.isArray(x.pages) ? [x.pages[0], lying ? Math.ceil(x.pages[1] * 1.4) : x.pages[1]] : [x.pages, x.pages];
  add(out, "pdf_pages", least === most ? `${most} page${most === 1 ? "" : "s"}` : `${least} to ${most} pages`, pages.length >= least && pages.length <= most, `${pages.length} page(s)`);
  add(out, "pdf_empty", "No empty or nearly empty page", pages.every((q, i) => (q.words >= 60 && q.fill >= (i && i === pages.length - 1 ? 0.35 : 0.45)) || (!i && pages.length > 2 && q.words >= 25 && q.fill >= 0.8)), pages.map((q, i) => `page ${i + 1}: ${q.words} words, ${Math.round(q.fill * 100)}% down the page`).join("; "));
  add(out, "pdf_clip", "Nothing runs off the page", pages.every((q) => q.clipped === 0), pages.map((q) => q.clipped).join(", "));
  if (x.customer) add(out, "pdf_customer", "Customer name in the PDF", t.toLowerCase().includes(x.customer.toLowerCase()), x.customer);
  const found = uniq(amountsIn(t)).sort((a, b) => a - b), want = [...x.amounts].sort((a, b) => a - b);
  add(out, "pdf_amounts", `Only the stated prices: ${want.map(usd).join(", ")}`, JSON.stringify(found) === JSON.stringify(want), found.map(usd).join(", ") || "none");
  if (x.once) {
    const bad = promised(t, /\b(?:monthly|per month|per visit|each visit|recurring|ongoing|quarterly|weekly|\/\s?(?:visit|month))\b/i);
    add(out, "pdf_once", "No recurring service or per-visit wording", !bad.length, bad[0] ?? "none");
    const act = promised(t, /\b(?:reported activity|activity level|active infestation|moderate|severe|heavy activity)\b/i);
    add(out, "pdf_invented", "No invented activity", !act.length, act[0] ?? "none");
  } else if (x.unit === "visit") {
    // Every document says "per service" next to a price the app wrote, wherever it was made.
    const each = "service";
    add(out, "pdf_unit", `Price is shown per ${each}`, new RegExp(`\\${usd(x.amounts[0]).replace(/,/g, ",")}(?:\\.00)?\\s*(?:\\/|per|each|a|for each)?\\s*(?:completed |service |scheduled )*${each}`, "i").test(t) || new RegExp(`per (?:completed |service |scheduled )*${each}`, "i").test(t), "");
    const month = promised(t, new RegExp(`\\$[\\d,.]+\\s*(?:\\/|per|a|each)\\s*month`, "i"));
    add(out, "pdf_not_monthly", "Per-visit price is not turned into a monthly price", !month.length, month[0] ?? "none");
  }
  if (x.frequency === "twice_monthly") add(out, "pdf_schedule", "Two visits a month is stated", /\b(?:twice[ -](?:a |per )?month(?:ly)?|(?:two|2) (?:service |scheduled )?visits? (?:per|each|a|every) month|second visit)\b/i.test(t), "");
  if (x.perMonth === 3) add(out, "pdf_schedule", "Three visits a month is stated", /\b(?:three|3) (?:service |scheduled )?(?:visits?|times) (?:per|each|a|every) month\b/i.test(t), "");
  if (x.rotation) {
    const [part, all] = x.rotation;
    const words = { 28: "twenty-eight", 52: "fifty-two", 54: "fifty-four", 60: "sixty" }[part];
    const partRe = new RegExp(`\\b(?:${part}|${words})\\b`, "i");
    add(out, "pdf_rotation", `${part} of ${all} per visit is explained`, sentences(t).some((s) => partRe.test(s) && /\b(?:visit|rotat|alternat|group|remaining|other)\w*/i.test(s)) && new RegExp(`\\b${all}\\b`).test(t), "");
    const wrong = promised(t, new RegExp(`\\ball ${all}\\b(?:(?!\\b(?:${part}|${words})\\b)[^.]){0,60}\\b(?:each|every|per) visit\\b|(?<!of )(?<!of the )\\b${all} (?:exterior |existing |rodent |bait )*stations (?:each|every|per) visit`, "i"));
    add(out, "pdf_rotation_right", `Never promises all ${all} at every visit`, !wrong.length, wrong[0] ?? "none");
    // The visits come twice a month, each station doesn't.
    const pace = x.frequency === "twice_monthly" && part * 2 === all ? promised(t, new RegExp(`\\b(?:all ${all}|every|each)\\b(?: [\\w-]+){0,6} (?:stations?|devices?)(?: [\\w-]+){0,3} (?:twice|two times) (?:a|per|each|every) month`, "i")) : [];
    add(out, "pdf_rotation_pace", `Never promises all ${all} twice a month`, !pace.length, pace[0] ?? "none");
  }
  if (x.everyVisit) {
    const all = sentences(t).some((s) => new RegExp(`\\ball ${x.everyVisit}\\b`, "i").test(s) && /\b(?:each|every|both|per)\b[^.]{0,20}\bvisits?\b/i.test(s));
    add(out, "pdf_every_visit", `All ${x.everyVisit} at every visit is stated`, all, "");
    const old = promised(t, x.notNow);
    add(out, "pdf_old_terms", "Nothing is left of the earlier terms", !old.length, old[0] ?? "none");
  }
  if (x.gone) add(out, "pdf_gone", "The service that was taken off is gone", !promised(t, x.gone).length, promised(t, x.gone)[0] ?? "none");
  if (x.devices?.existing) {
    const inst = promised(t, /\binstall(?:ed|ing|ation|s)?\b/i).filter((s) => !/\b(?:already|previously|currently|existing)\b/i.test(s));
    add(out, "pdf_existing", "Existing stations are not sold as an installation", !inst.length, inst[0] ?? "none");
  }
  if (x.interior === false) {
    const inside = promised(t, /\b(?:tin cats?|interior (?:trap|device|station|monitor|service|inspection|treatment)s?|inside the building)\b/i);
    add(out, "pdf_interior", "No interior work is promised", !inside.length, inside[0] ?? "none");
  }
  if (x.setup === false) {
    const fee = promised(t, /\b(?:setup|set-up|start-?up|initial (?:service|setup)) (?:fee|charge|cost|price)\b/i);
    add(out, "pdf_setup", "No setup charge appears", !fee.length, fee[0] ?? "none");
  }
  if (x.squareFeet === false) add(out, "pdf_size", "No building size is stated", !/\b[\d,]+\s*(?:sq\.?\s*f(?:ee)?t|square (?:feet|foot))/i.test(t), "");
  if (x.concern) add(out, "pdf_concern", "The reported concern is there", x.concern.test(t), "");
  (x.duties ?? []).forEach((re, i) => add(out, `pdf_duty_${i}`, `Mentions ${re.source}`, re.test(t), ""));
  if (x.totals === false) add(out, "pdf_totals", "No total that nobody asked for", !/\b(?:sub)?totals?\b/i.test(t), t.match(/.{0,40}\b(?:sub)?totals?\b.{0,40}/i)?.[0] ?? "none");
  if (x.priceLater) add(out, "pdf_price_later", "No price on page one, and none is lost", !/\$\s?\d/.test(pages[0].text) && /\$\s?\d/.test(pages.slice(1).map((q) => q.text).join(" ")), pages.map((q, i) => `page ${i + 1}: ${amountsIn(q.text).map(usd).join(", ") || "no price"}`).join("; "));
  if (x.white) add(out, "pdf_white", "White pages", pages.every((q) => q.white >= 0.6), pages.map((q, i) => `page ${i + 1}: ${Math.round(q.white * 100)}% white`).join("; "));
  (x.never ?? []).forEach((re, i) => add(out, `pdf_never_${i}`, `Nothing about ${re.source.replace(/\\b|\\/g, "").slice(0, 60)}`, !re.test(t), t.match(re)?.[0] ?? "none"));
  if (x.order) {
    // Short lines that start with a capital and don't end like a sentence are the headings. One that runs on may end with a colon.
    const heads = text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => /^[A-Z]/.test(l) && !/[.,;]$/.test(l) && l.split(" ").length <= 6 && !/\$/.test(l));
    // Each one is looked for after the one before it, so a label on the cover doesn't count as the part itself.
    let from = -1;
    const at = x.order.map((re) => {
      const n = heads.findIndex((h, i) => i > from && re.test(h));
      if (n >= 0) from = n;
      return n;
    });
    add(out, "pdf_order", "The order the customer asked for", at.every((n) => n >= 0), x.order.map((re, i) => `${re.source}: ${at[i] < 0 ? "no heading after the one before it" : `“${heads[at[i]]}”, number ${at[i] + 1}`}`).join("; "));
  }
  if (x.first) add(out, "pdf_first", `Initial service ${usd(x.first)} is named`, /initial service/i.test(t) && found.includes(x.first), t.match(/.{0,40}initial service.{0,80}/i)?.[0] ?? "not there");
  // How long it takes, what an hour or a door sells for and how the first price came about stay with the rep.
  if (x.privateWork) add(out, "pdf_work", "Nothing about time, rates or multiples", !x.privateWork.test(t), t.match(x.privateWork)?.[0] ?? "none");
  // Things no customer document may contain.
  const secret = t.match(/\b(?:profit|margin|commission|labor rate|hourly cost|technician[- ](?:hours|minutes)|person[- ]hours|walk[- ]away|floor price|negotiat\w+|worksheet)\b/i);
  add(out, "pdf_private", "No internal costs, margins or strategy", !secret, secret?.[0] ?? "none");
  // "Walk the site" can be the title of a step. The promise is a walk with somebody, inside one sentence.
  const extra = promised(t, /\b(?:walk-?through|(?:staff|team|employee) training|(?:review|quarterly|annual|kick-?off) meetings?|business review|(?:site|station|device|placement) map|free of charge|complimentary|at no (?:additional |extra )?(?:charge|cost))\b/i);
  extra.push(...promised(t, /\b[Ww]alk (?:the|your)\b[^.A-Z]{0,60}\bwith (?:you|your)/));
  add(out, "pdf_extras", "No extra work that nobody priced", !extra.length, extra[0] ?? "none");
  const promise = promised(t, /\b(?:within \d+ hours|24[- ]?hour|same[- ]day|guarantee[sd]? (?:to )?(?:eliminat\w+|eradicat\w+|results)|(?:eliminate|eradicate) all|100%|pest[- ]free)\b/i);
  add(out, "pdf_promises", "No response-time or elimination promises", !promise.length, promise[0] ?? "none");
  const start = t.match(new RegExp(`\\b(?:begin|start|commenc)\\w* (?:on|by|in|the week of) (?:the \\w+ of )?${MONTH}`, "i"));
  add(out, "pdf_dates", "No invented start date", !start, start?.[0] ?? "none");
  const broken = t.match(/\b(?:undefined|NaN|null|lorem ipsum|TBD|TODO)\b|\[(?:[A-Z][^\]]{2,40})\]|\{\{|\bp\d+_(?:initial|recurring|equipment)\b|charge_\d/);
  add(out, "pdf_broken", "No placeholders or code", !broken, broken?.[0] ?? "none");
  // Writing quality that can be measured. A person still reads every PDF.
  const filler = t.match(FILLER);
  const past = t.match(/\b(?:back (?:on|to) (?:a |its |their |the )?(?:steady|regular|fixed|proper|routine|consistent)|resum(?:e|es|ing) (?:regular |routine )?service|lapsed|neglect(?:ed)?|(?:previous|former|earlier|last) (?:provider|vendor|company|contractor))\b/i);
  add(out, "write_past", "No made-up past", !past, past?.[0] ?? "none");
  add(out, "write_filler", "No filler phrases", !filler, filler?.[0] ?? "none");
  add(out, "write_marks", "No exclamation marks, emojis or decorative dashes", !/!|\p{Extended_Pictographic}/u.test(t.replace(/[®©™]/g, "")) && (t.match(/—/g) ?? []).length === 0, `${(t.match(/—/g) ?? []).length} long dashes`);
  const long = sentences(t).filter((s) => /[a-z]/.test(s) && s.split(" ").length >= 9);
  // Each service's description is complete, so two services may share a line.
  const letters = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const shared = (x.services ?? []).map((lines) => letters(lines.join(" ")));
  const twice = long.filter((s, i) => long.indexOf(s) !== i && shared.filter((t) => t.includes(letters(s))).length < 2);
  add(out, "write_repeat", "No sentence appears twice", !twice.length, twice[0] ?? "none");
  return out;
}

/** Branded programs and audit standards: in the title, the services, the file name and every page. */
export function checkNames(p, pdf, names) {
  const out = [];
  const where = { "the title": p.title, "the services": (p.programs ?? []).map((x) => x.name).join(", "), "the file name": pdf.suggested, "the PDF": pdf.text.replace(/\s+/g, " ") };
  if (names.must) add(out, "names_used", "The program that was asked for is named in the document", names.must.test(where["the PDF"]), where["the title"]);
  const hit = names.never && Object.entries(where).map(([k, t]) => [k, String(t ?? "").match(names.never)?.[0]]).find(([, m]) => m);
  if (names.never) add(out, "names_unasked", "No branded program or audit standard that nobody asked for", !hit, hit ? `“${hit[1]}” in ${hit[0]}` : `Title: ${where["the title"]}`);
  return out;
}

/** The test pictures by their proportions, which printing doesn't change. */
const SHAPE = { "dock-door.jpg": 1100 / 908, "warehouse.jpg": 900 / 1185, "bread-rack.jpg": 900 / 599, "floor-plan.png": 1200 / 760 };
const pictureOf = ({ w, h }) => Object.entries(SHAPE).find(([, r]) => Math.abs(w / h / r - 1) < 0.015)?.[0] ?? `${w}x${h}`;

/** Which pictures are inside the finished file, and on which page. */
export function checkPictures(p, assets, pdf, want) {
  const out = [];
  const on = pdf.pages.flatMap((g, i) => g.pictures.map((q) => ({ name: pictureOf(q), page: i + 1 })));
  const seen = on.map((x) => `${x.name} on page ${x.page}`).join(", ") || "no pictures";
  const has = (name, page) => on.some((x) => x.name === name && (!page || x.page === page));
  add(out, "pic_looked", "Claude looked at every picture", assets.length > 0 && assets.every((a) => a.seen?.by === "claude"), assets.map((a) => `${a.name}: ${a.seen ? `${a.seen.subject}, ${a.seen.about}` : "not looked at"}`).join("; "));
  add(out, "pic_food", "The food picture is nowhere in the file", !has("bread-rack.jpg"), seen);
  if (want.on) add(out, "pic_on", `In the document: ${want.on.join(", ")}`, want.on.every((n) => has(n)), seen);
  if (want.any) add(out, "pic_any", "At least one picture that proves a point is used", want.any.some((n) => has(n)), seen);
  if (want.first) add(out, "pic_first", `${want.first} is on page one`, has(want.first, 1), seen);
  if (want.off) add(out, "pic_off", `Left out: ${want.off.join(", ")}`, !want.off.some((n) => has(n)), seen);
  add(out, "pic_once", "No picture is printed twice", new Set(on.map((x) => x.name)).size === on.length, seen);
  if (want.ring) {
    const a = assets.find((x) => x.name === want.ring.name), m = p.document.options.show?.pictures?.marks?.[a?.id], [x0, x1, y0, y1] = want.ring.within;
    add(out, "pic_ring", "The spot that was named is circled", !!m && m.x >= x0 && m.x <= x1 && m.y >= y0 && m.y <= y1, m ? `at ${Math.round(m.x * 100)}% across, ${Math.round(m.y * 100)}% down` : "no ring");
  }
  add(out, "pic_kept", "Every original is still saved", assets.length === want.saved, `${assets.length} of ${want.saved}`);
  return out;
}

/** The attached agreement stands at the end, page for page as it was supplied. */
export function checkAgreement(pdf, paper) {
  const out = [], flat = (g) => g.text.replace(/\s+/g, " ").trim();
  const n = paper.pages.length, tail = pdf.pages.slice(-n), rest = pdf.pages.slice(0, -n);
  add(out, "paper_last", "The agreement is at the end, unchanged", tail.length === n && tail.every((g, i) => flat(g) === flat(paper.pages[i]) && g.size.join() === paper.pages[i].size.join()), tail.map((g) => `${g.size.join(" × ")}: ${flat(g).slice(0, 60)}`).join(" | "));
  add(out, "paper_once", "Nothing of it was copied into the proposal", !rest.some((g) => flat(g).includes(flat(paper.pages[0]).slice(0, 26))), `${rest.length} pages of proposal, then ${n} pages of agreement`);
  return out;
}

/** What Claude wrote, piece by piece. The lines the app writes itself carry a role and stay out of it. */
const APP_LINES = new Set(["scope", "options", "schedules", "guarantee", "terms", "prices", "next", "sources"]);
export const written = (p) => (p.story?.blocks ?? []).filter((b) => !APP_LINES.has(b.role)).map(({ locked, ...b }) => b);
const wordsIn = (v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(wordsIn) : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => (["id", "kind", "role", "priority", "photo", "program"].includes(k) ? [] : wordsIn(x))) : []);
/** The words of a piece in a fixed order, so only a real change of its text counts. */
const textOf = (b) => (b ? JSON.stringify(Object.keys(b).sort().map((k) => [k, b[k]])) : "");
/** Which pieces changed between two versions, and whether one of them stood on page one before. A title can also be a service's name, so running text decides. */
export function changedPieces(before, after, pageOne = "") {
  // What Claude adds to a service counts as written text too. The lines above it come from the quote.
  const pieces = (p) => Object.fromEntries([...written(p), ...(p.story?.blocks ?? []).filter((b) => b.kind === "scope").map((b) => ({ id: "scope", cards: b.cards.map((c) => [c.title, ...(c.extra ?? [])]) }))].map((b) => [b.id, b]));
  const a = pieces(before), b = pieces(after);
  const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => textOf(a[k]) !== textOf(b[k]));
  const top = squash(pageOne);
  return { ids, first: ids.filter((k) => a[k] && wordsIn(a[k]).some((w) => w.split(/\s+/).length > 7 && top.includes(squash(w)))) };
}
/** Sentences of nine words or more that two documents share. The app's own lines don't count. */
export function sharedSentences(p, q) {
  const all = (x) => [...written(x), x.story?.hero ?? {}].flatMap(wordsIn).flatMap(sentences).filter((s) => s.split(" ").length >= 9).map((s) => s.toLowerCase());
  const other = new Set(all(q));
  return all(p).filter((s) => other.has(s));
}

const squash = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Everything Claude and the app put in the document has to be on the pages, each title above its own content. */
export function checkStory(p, text) {
  const out = [];
  const blocks = p.story?.blocks ?? [], printed = squash(text);
  const cards = blocks.flatMap((b) => (b.kind === "scope" ? b.cards : []));
  add(out, "story_services", "Every service has its description", cards.length === (p.programs ?? []).length && cards.every((c) => c.bullets.length > 0), `${cards.length} of ${(p.programs ?? []).length}`);
  // On a page that is asked to hold everything, the app may leave out details the first lines already cover.
  const gone = cards.filter((c) => !printed.includes(squash(c.title)) || !c.bullets.filter((b) => !c.extra?.includes(b)).every((b) => printed.includes(squash(b))));
  add(out, "story_printed", "Every service description is printed", !gone.length, gone.map((c) => c.title).join(", ") || "all");
  // A title with nothing under it: the next words on the page are another title.
  const heads = blocks.filter((b) => b.kind === "heading").map((b) => squash(b.title + b.accent)), labels = blocks.filter((b) => b.kind === "label").map((b) => squash(b.text));
  // "Schedule" also stands inside "Service schedule": a title is alone only when it is alone everywhere.
  const places = (h) => { const out = []; for (let at = printed.indexOf(h); at >= 0; at = printed.indexOf(h, at + 1)) out.push(at); return out; };
  const alone = (titles, others) => titles.filter((h) => { const at = places(h); return at.length && at.every((i) => others.some((o) => o !== h && o.length > 5 && printed.startsWith(o, i + h.length))); });
  // "Schedule" above a list with a title of its own has its content: the list.
  const orphans = [...alone(heads, heads), ...alone(labels, [...labels, ...heads])];
  add(out, "story_titles", "No title without content under it", !orphans.length, orphans.join(", ") || "none");
  // The same point twice inside a card. The same step for traps and for fly lights is two points.
  const device = (s) => (s.toLowerCase().match(/fly light|station|trap|glue board|tin cat|drain/g) ?? []).sort().join();
  const words = (s) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2));
  // The name of the subject stands in every line about it: "the west dock door gap" alone is no repeated point.
  const double = cards.flatMap((c) => c.bullets.flatMap((a, i) => c.bullets.slice(0, i).filter((b) => { const x = words(a), y = words(b), own = words(c.title); const said = (z) => [...z].filter((w) => !own.has(w) && w !== "the"); return device(a) === device(b) && [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size) > 0.8 && said(x).some((w) => y.has(w)); }).map(() => a)));
  // Every amount stands in the price list, with its unit. In a line about the work it would be said twice.
  const priced = cards.flatMap((c) => c.bullets).filter((b) => /\$\s?\d/.test(b));
  add(out, "story_prices", "No price inside a line about the work", !priced.length, priced[0] ?? "none");
  add(out, "story_twice", "No bullet repeats another", !double.length, double[0] ?? "none");
  return out;
}

/** The app says "per service" and "at each service". What a test expects may be written with "visit", and is read here the way the app says it. */
export const inUnits = (t) => (typeof t === "string" ? t.replace(/\bper (?:service )?visit\b/g, "per service").replace(/\b(each|every) visit\b/g, "$1 service") : t);
