/**
 * Field Intelligence with the rep's own AI, used the way a rep does it: scan a territory, research one address,
 * look for surveys, a local bid and an award, and stop a search. The places are real, because a search for made-up
 * ones finds nothing. What is checked is the evidence, never a particular business: every result has a page that
 * opens and says it, a date that fits, the right place, and says what wasn't found.
 *
 * The report and the files next to it are public. So they name pages and counts, and no person, phone or mailbox.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { flat, rail, until } from "./desk.mjs";

/** The workspace's own controls. Everything that depends on how it looks stands here. */
const AT = {
  frame: 'iframe[title="Field Intelligence"]',
  menu: { radar: "Opportunity Radar", site: "Site Intelligence", field: "Reports & bids" },
  // Opportunity Radar
  settings: '[data-a="settings"]',
  territory: "#area",
  days: "#days",
  signals: '#setup input[name="type"]',
  scanPrice: "#setup",
  scan: '#setup button[value="web"]',
  leads: "#leads .rowBtn",
  // Site Intelligence. Research asks once more, with its price beside it.
  address: "#address",
  research: '#hits [data-a="researchAddress"]',
  sitePrice: "#modal",
  go: '[data-a="goResearch"]',
  tab: (name) => `#siteTabs [data-v="${name}"]`,
  contacts: "#facts",
  // Reports & bids
  documents: '[data-fd="mode"][data-n="discover"]',
  bidDesk: '[data-fd="mode"][data-n="bids"]',
  local: '[data-fd="bidview"][data-n="portals"]',
  topic: '#fdForm [name="topic"]',
  words: '#fdForm [name="query"]',
  where: '#fdForm [name="where"]',
  deskPrice: ".fdHint",
  search: '#fdForm button[type="submit"]',
  stop: '[data-fd="cancel"]',
  found: '#fdList [data-fd="choose"]',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const at = (page, css) => page.frameLocator(AT.frame).locator(`${css}:visible`).first();
const count = (page, css) => page.frameLocator(AT.frame).locator(css).count();
/** Runs in every page before anything else: keeps what the app tells the workspace, word for word. */
const listen = () => addEventListener("message", (e) => e.data?.channel === "intel:1" && (window.__intel ??= []).push(e.data));
/** Everything the workspace has been told since it was opened. */
async function told(page) {
  const handle = await page.locator(AT.frame).elementHandle({ timeout: 20_000 });
  const frame = await handle.contentFrame();
  return frame.evaluate(() => JSON.parse(JSON.stringify(window.__intel ?? [])));
}

/**
 * Presses something and waits for the answer of the AI, which is told from free lookups by what it brings. Returns
 * it with the words shown on the way, or what the app said instead.
 */
async function answer(s, list, press, h) {
  const { page } = s, from = (await told(page)).length, first = s.calls.length;
  await press();
  const mine = (m) => m.action === "result" && (list === "contacts" ? Array.isArray(m.result?.site?.contacts) : Array.isArray(m.result?.[list]));
  let news = [], asked;
  for (const end = Date.now() + h.WAIT; Date.now() < end; await sleep(500)) {
    news = (await told(page)).slice(from);
    // Progress comes only from the AI, so its number tells which refusal is the one that counts.
    asked ??= news.find((m) => m.action === "progress")?.id;
    if (news.some((m) => mine(m) || (m.error && (!asked || m.id === asked)))) break;
  }
  await Promise.allSettled(s.pending);
  const last = news.findLast((m) => mine(m) || (m.error && (!asked || m.id === asked)));
  return { result: last?.result, error: last ? (last.error ?? "") : "no answer in time", steps: news.filter((m) => m.action === "progress").map((m) => m.text), calls: s.calls.slice(first) };
}

// ───────────────────────── Pages ─────────────────────────

const pages = new Map();
/** Opens a page once, from here and not from the app. Some sites refuse a script: that shows at least that the page is there. */
async function open(url) {
  if (!pages.has(url))
    pages.set(
      url,
      (async () => {
        try {
          const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(25_000), headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8", "accept-language": "en-US,en;q=0.9" } });
          const text = r.ok && /html|text|json|xml/.test(r.headers.get("content-type") ?? "") ? (await r.text()).slice(0, 3_000_000) : "";
          return { status: r.status, text: text.replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;|&#8217;/g, "'").replace(/\s+/g, " ") };
        } catch (e) {
          return { status: /ENOTFOUND|ERR_NAME/.test(`${e.cause?.code} ${e.message}`) ? 0 : -1, text: "" };
        }
      })(),
    );
  return pages.get(url);
}
const host = (url) => new URL(url).hostname.replace(/^www\./, "");
/** Every size a page gives, also "1.8 million" and "84 thousand". */
const sizes = (t) => new Set([...t.toLowerCase().replace(/(?<=\d),(?=\d)/g, "").matchAll(/(\d+(?:\.\d+)?)[\s-]*(million|thousand)?/g)].map((m) => Math.round(m[1] * ({ million: 1e6, thousand: 1e3 }[m[2]] ?? 1))));
const plain = (t) => t.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\d]+/gu, " ");

/** Links that lead nowhere. One in five may: an index is always a little behind the web. */
async function links(h, urls) {
  const all = [...new Set(urls)];
  if (!h.live) return h.pass("links", "The pages behind the results open (not tried in a simulated run)", all.every((u) => u.startsWith("https://")), all.map(host).join(", "));
  const seen = [];
  for (let i = 0; i < all.length; i += 6) seen.push(...(await Promise.all(all.slice(i, i + 6).map(async (url) => ({ url, status: (await open(url)).status })))));
  const gone = seen.filter((x) => [0, 404, 410].includes(x.status)), silent = seen.filter((x) => x.status === -1);
  return h.pass("links", "The pages behind the results open", all.length > 0 && gone.length <= Math.floor(all.length / 5), `${all.length} pages, ${gone.length} gone${gone.length ? `: ${gone.map((x) => `${host(x.url)} ${x.status || "no such site"}`).join(", ")}` : ""}${silent.length ? `, ${silent.length} didn't answer in time` : ""}, ${seen.filter((x) => [401, 403, 429].includes(x.status)).length} closed to scripts`);
}
/**
 * Reads the pages again and looks for what was taken from them. `facts` are [what it is, its pages, a test of the
 * page's text]. Pages that can't be read from here (files, closed to scripts, built by scripts) are left out.
 */
async function proof(h, label, facts, least = 0.7) {
  if (!h.live) return [];
  let [read, proven] = [0, 0];
  const missing = [];
  for (const [what, urls, test] of facts) {
    const texts = (await Promise.all(urls.map(open))).map((p) => p.text).filter((t) => t.length > 400);
    if (!texts.length) continue;
    read++;
    if (texts.some(test)) proven++;
    else missing.push(`${what} on ${host(urls[0])}`);
  }
  return [h.pass("proof", label, !read || proven / read >= least, `${proven} of ${read} found again on their own page, ${facts.length - read} pages can't be read from here${missing.length ? `. Not found: ${missing.join("; ")}` : ""}`)];
}

// ───────────────────────── What holds for every search ─────────────────────────

/** What a call cost, from its own count of tokens and the published prices of 2026-12-31. */
function cents(calls, ai) {
  const [fresh, kept, stored, out] = ai === "OpenAI" ? [8, 0.4, 8, 40] : [4, 0.2, 5, 20];
  return calls.reduce((sum, c) => sum + ((c.inputTokens - (c.cachedTokens ?? 0) - (c.writtenTokens ?? 0)) * fresh + (c.cachedTokens ?? 0) * kept + (c.writtenTokens ?? 0) * stored + (c.outputTokens ?? 0) * out) / 10_000 + (c.searches ?? 0), 0) || 0;
}
/** Only the made-up proposal has these words. Amounts and numbers alone can stand on any page. */
const private_ = /Meridian Works|Robin Example|Gate code|last vendor|\$390\b/i;
/** One tap is one search and a step to sort it, for an address also a second look on the business's own website, with the public words and nothing of the proposal, and progress from the real search. */
function apart(h, x, asked, most) {
  const raw = x.calls.map((c) => c.raw ?? "").join("\n");
  const never = raw.match(private_)?.[0];
  return [
    h.pass("calls", `One tap is at most ${most} requests`, x.calls.length > 0 && x.calls.length <= most && x.calls.every((c) => c.status === 200), `${x.calls.length} requests: ${x.calls.map((c) => `${c.task} ${c.status}`).join(", ")}`),
    h.pass("asked", "The rep's public words went out", asked.every((w) => raw.includes(JSON.stringify(w).slice(1, -1))), asked.join(", ")),
    h.pass("private", "No customer, person, price or note of the proposal went out", !!raw && !never, never ?? ""),
    h.pass("progress", "The rep saw what was searched for", x.steps.some((t) => /^Searching: \S/.test(t)), x.steps.slice(0, 8).join(" / ")),
    h.pass("cost", "What it cost, by its own count of tokens", true, `about ${Math.round(cents(x.calls, h.ai))} cents, ${x.calls.reduce((n, c) => n + (c.searches ?? 0), 0)} searches, ${x.calls.map((c) => `${c.inputTokens} in (${c.cachedTokens ?? 0} read again) and ${c.outputTokens} out`).join(", then ")}`),
  ];
}
const other = (h) => (h.ai === "Claude" ? "OpenAI" : "Claude");
/** The workspace names the AI that answers, and never the other one. */
async function names(s, h) {
  const text = await flat(s.page.frameLocator(AT.frame).locator("body")).catch(() => "");
  return h.pass("ai_name", `The workspace never says ${other(h)} while ${h.ai} is picked`, !!text && !new RegExp(`\\b${other(h)}\\b`).test(text), text.match(new RegExp(`.{0,60}\\b${other(h)}\\b.{0,40}`))?.[0] ?? "");
}
/** Before the tap the rep reads what it costs, on whose account, and what is sent. */
async function priced(s, h, css) {
  const text = await flat(at(s.page, css)).catch(() => "");
  return h.pass("price", "The price, the account and what is sent stand beside the button", /\b(?:cents|dollar)\b/.test(text) && /your own/.test(text) && /\bonly\b[^.]*\bsent\b/i.test(text), text.match(/[^.]*(?:cents|dollar|own)[^.]*\.[^.]*\./)?.[0]?.trim() ?? text.slice(0, 200));
}
const keep = (h, name, data) => writeFileSync(join(h.OUT, `${name}.result.json`), JSON.stringify(data, null, 1));
/**
 * What the AI delivered, next to the result, to see later why something was confirmed or not. Names of people, phone
 * numbers and mailboxes are blacked out: files of a public repository are public.
 */
function record(h, name, calls) {
  // A name is what the AI sorted as one, and whatever two or three capital words stand beside a job.
  const WORD = "[A-Z][\\w’'-]+", NAME = `${WORD} (?:[A-Z]\\. )?${WORD}`, JOB = "(?:[A-Za-z&]+ ){0,4}(?:[Mm]anager|[Dd]irector|[Aa]dministrator|[Cc]ounsel|[Pp]resident|[Oo]fficer|[Pp]rincipal|[Oo]wner|[Cc]hef|[Cc]hair)";
  const texts = calls.flatMap((c) => [c.answer ?? "", ...(c.body ?? "").split("\n").filter((l) => /cited_text|"snippet"|"title"/.test(l))]);
  const beside = [new RegExp(`(${NAME})(?=\\W{1,8}(?:is |as |the |our |new )*${JOB}\\b)`, "g"), new RegExp(`${JOB}\\W{1,6}(${NAME})`, "g"), /"name":\s*"([^"]{4,80})",\s*"role"/g, /[Aa]ppoints? ([A-Z][\w’'-]+ [A-Z][\w’'-]+)/g];
  const people = [...new Set(texts.flatMap((t) => beside.flatMap((r) => [...t.matchAll(r)].map((m) => m[1]))))].filter((n) => !/\b(?:Center|Convention|Street|Operations|Services|Facilities|Department|Authority|County|Columbus|Global|General|Capital|Projects?)\b/.test(n)).flatMap((n) => [n, n.split(" ").at(-1)]).filter((n) => n.length > 3);
  const black = (t) => people.reduce((x, n) => x.split(n).join("[name]"), String(t)).replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[mailbox]").replace(/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}/g, (m) => `[phone ending in ${m.slice(-2)}]`);
  const events = (c) => (c.body ?? "").split("\n").filter((l) => l.startsWith("data: ")).flatMap((l) => { try { return [JSON.parse(l.slice(6))]; } catch { return []; } });
  const of = (c) => {
    const all = events(c), done = all.findLast((e) => e.type === "response.completed")?.response.output ?? [];
    const cited = all.flatMap((e) => (e.delta?.type === "citations_delta" ? [{ page: e.delta.citation.url, title: e.delta.citation.title, words: black(e.delta.citation.cited_text) }] : []));
    const calls_ = done.filter((o) => o.type === "web_search_call");
    return {
      task: c.task,
      answer: black(c.answer ?? ""),
      ...(cited.length ? { cited } : {}),
      ...(calls_.length ? { opened: calls_.flatMap((o) => (!o.action || o.action.type === "search" ? [] : [o.action.url])), results: calls_.flatMap((o) => (o.results ?? []).map((r) => ({ page: r.url, words: black(r.snippet ?? "").slice(0, 1500) }))).slice(0, 40), cites: done.flatMap((o) => (o.content ?? []).flatMap((p) => (p.annotations ?? []).map((a) => ({ page: a.url, title: a.title })))) } : {}),
    };
  };
  writeFileSync(join(h.OUT, `${name}.evidence.json`), JSON.stringify(calls.map(of), null, 1));
}

/** Opens one of the three tools through the app's own menu. */
async function tool(s, view) {
  await rail(s.page, AT.menu[view]).click();
  await s.page.waitForURL(new RegExp(`/field/?\\?view=${view}`), { timeout: 20_000 });
  await until(async () => String((await told(s.page)).some((m) => m.action === "configure")), (x) => x === "true", 30_000);
  await sleep(1200);
}

export const FIELD = {
  /** A made-up proposal with everything that must stay here, and the workspace opened from the menu. */
  async start(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "");
    await page.getByRole("button", { name: "Step by step" }).click();
    await page.waitForURL(/proposal\?id=/, { timeout: 20_000 });
    for (const [label, value] of Object.entries(turn.fields)) await page.getByLabel(label, { exact: true }).fill(value);
    await sleep(700);
    const id = new URL(page.url()).searchParams.get("id");
    await h.go(s, `proposal?id=${id}&step=7`);
    await page.getByRole("button", { name: /^Notes for yourself/ }).click();
    await page.getByLabel("Never in the customer PDF").fill(turn.note);
    await sleep(700);
    memo.job = (await h.table(page, "proposals")).find((p) => p.id === id);
    await s.ctx.addInitScript(listen);
    const before = s.calls.length;
    await h.go(s, "");
    await tool(s, "radar");
    await h.shot(s, `${name}-radar`, false);
    const set = (await told(page)).findLast((m) => m.action === "configure") ?? {};
    out.push(h.pass("open", "Opportunity Radar opens from the menu", (await count(page, AT.leads)) > 0, `${await count(page, AT.leads)} leads in the dated view`));
    out.push(h.pass("connected", `It knows that ${h.ai} can be asked, and asks only on a tap`, set.configured === true && set.ai === h.ai && set.research === "ask", JSON.stringify({ configured: set.configured, ai: set.ai, research: set.research })));
    out.push(h.pass("free", "Opening it asks no AI", s.calls.length === before, `${s.calls.length - before} requests`));
    return out;
  },

  /** Dated leads for a territory the kit has no records of. */
  async scan(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await at(page, AT.settings).click();
    await at(page, AT.territory).fill(turn.territory);
    await at(page, AT.days).selectOption(String(turn.days));
    for (const box of await page.frameLocator(AT.frame).locator(AT.signals).all()) await box.setChecked(turn.signals.includes(await box.getAttribute("value")));
    await h.shot(s, `${name}-asked`, false);
    out.push(await priced(s, h, AT.scanPrice));
    const x = await answer(s, "opportunities", () => at(page, AT.scan).click(), h);
    record(h, name, x.calls);
    await sleep(1500);
    await h.shot(s, `${name}-leads`, false);
    if (x.error) return [...out, h.pass("scan", `${h.ai} scanned the territory`, false, x.error), ...apart(h, x, [], 4)];
    const { opportunities: all, warnings } = x.result, leads = all.filter((l) => l.origin === "web");
    keep(h, name, { leads: all, warnings, steps: x.steps });
    const first = new Date(Date.now() - (turn.days + 1) * 86_400_000).toISOString().slice(0, 10), today = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const state = turn.territory.split(",").at(-1).trim(), wrong = (list) => list.map((l) => `${l.name} ${l.date} ${l.address || l.city}`).join("; ");
    out.push(h.pass("scan", `${h.ai} found dated leads in ${turn.territory}`, leads.length > 0, `${leads.length} leads, ${all.length - leads.length} from federal notices: ${leads.map((l) => `${l.category} ${l.date}`).join(", ")}. ${warnings.join(" ")}`));
    const late = leads.filter((l) => !(l.date >= first && l.date <= today)), away = leads.filter((l) => l.address && !new RegExp(`\\b${state}\\b|michigan|ohio`, "i").test(l.address));
    out.push(h.pass("dates", `Every lead has a date within ${turn.days} days`, !late.length, wrong(late)));
    out.push(h.pass("kinds", "Only the signals that were picked", leads.every((l) => turn.signals.includes(l.category)), [...new Set(leads.map((l) => l.category))].join(", ")));
    out.push(h.pass("place", "No lead lies outside the territory's state", !away.length, wrong(away)));
    out.push(h.pass("sources", "Every lead names its page", leads.every((l) => l.sources.length && l.sources.every((x) => /^https:\/\/[^/]+\.[a-z]+/.test(x.url))), leads.map((l) => l.sources.map((x) => host(x.url)).join("+")).join(", ")));
    out.push(h.pass("bids", "A bid from a web page is never called open", leads.filter((l) => l.category === "bid").every((l) => /Check its status/.test(l.reason)) && !leads.some((l) => "status" in l || /\bverified\b/i.test(l.event))));
    out.push(h.pass("gaps", "It says where a street address is missing, and that a web search doesn't see everything", (leads.every((l) => l.address) || warnings.some((w) => /only a city/.test(w))) && warnings.some((w) => /doesn’t see everything/.test(w)), warnings.join(" ")));
    out.push(await links(h, leads.flatMap((l) => l.sources.map((x) => x.url))));
    const telling = (l) => plain(l.name).split(" ").filter((w) => w.length > 3)[0] ?? plain(l.name).trim();
    out.push(...(await proof(h, "The pages name the business", leads.map((l) => [`a ${l.category} lead`, l.sources.map((x) => x.url), (t) => plain(t).includes(telling(l))]))));
    out.push(h.pass("shown", "The leads are in the list", (await count(page, AT.leads)) >= Math.min(1, leads.length), `${await count(page, AT.leads)} rows`));
    out.push(...apart(h, x, [turn.territory], 4), await names(s, h));
    return out;
  },

  /** Everything public about one address: who is there, how to reach them, how big it is, and what nobody publishes. */
  async site(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await tool(s, "site");
    await at(page, AT.address).fill(turn.address);
    await at(page, AT.research).click();
    await at(page, AT.go).waitFor({ timeout: 10_000 });
    out.push(await priced(s, h, AT.sitePrice));
    await h.shot(s, `${name}-asked`, false);
    const x = await answer(s, "contacts", () => at(page, AT.go).click(), h);
    record(h, name, x.calls);
    await sleep(1500);
    await h.shot(s, `${name}-site`, false);
    if (x.error) return [...out, h.pass("brief", `${h.ai} researched the address`, false, x.error), ...apart(h, x, [], 5)];
    const { site, warnings } = x.result, said = warnings.join(" ");
    // Names of people and ways to reach them stay out of files that everybody can open.
    keep(h, name, { ...site, contacts: site.contacts.map((c) => ({ ...c, value: c.kind === "website" ? c.value : "[kept out of the report]" })), decisionMakers: site.decisionMakers.map((p) => ({ ...p, name: "[kept out of the report]" })), toCheck: site.toCheck.map(({ what, source, value }) => ({ what, page: source.url, shown: !!value })), warnings: warnings.filter((w) => !site.toCheck.some((c) => c.text === w)), steps: x.steps });
    const quiet = warnings.filter((w) => !site.toCheck.some((c) => c.text === w)).join(" ");
    const known = Object.entries(site.fields).filter(([, f]) => f.status !== "unknown"), open_ = Object.entries(site.fields).filter(([, f]) => f.status === "unknown");
    out.push(h.pass("brief", `${h.ai} confirmed who is at the address`, site.name !== "Commercial site" && site.address === turn.address && !!site.sources?.length, `${site.name}: ${known.map(([k, f]) => `${k} ${f.status}`).join(", ")}. ${quiet}`));
    out.push(h.pass("cited", "Every statement, contact, person and size has its page", [...known.map(([, f]) => f), ...site.contacts, ...site.decisionMakers, ...site.areas].every((f) => f.sources.length && f.sources.every((x) => x.url.startsWith("https://"))), `${known.length} statements, ${site.contacts.length} contacts, ${site.decisionMakers.length} people, ${site.areas.length} sizes`));
    out.push(h.pass("reach", "There is a published way to reach the business", site.contacts.length > 0, site.contacts.map((c) => `${c.kind} (${c.scope}) on ${host(c.sources[0].url)}`).join(", ")));
    out.push(h.pass("kinds", "Every size says what it measures", site.areas.every((a) => ["building", "tenant", "footprint", "parcel"].includes(a.kind) && Number.isInteger(a.sqft)), site.areas.map((a) => `${a.sqft} ${a.kind}`).join(", ") || "no size published"));
    out.push(h.pass("open_points", "What nobody publishes is a question, without a source", open_.every(([, f]) => f.text && !f.sources.length), open_.map(([k]) => k).join(", ") || "none"));
    // The owner asks for these three first: each is confirmed, has a page to check, or is named as not found.
    const three = [["phone", site.contacts.some((c) => c.kind === "phone"), /Not found: [^.]*phone/], ["person", site.decisionMakers.length > 0, /Not found: [^.]*named contact/], ["size", site.areas.some((a) => /building|tenant/.test(a.kind)), /Not found: [^.]*floor area/]];
    const how = ([what, sure, gap]) => (sure ? "confirmed" : site.toCheck.some((c) => c.what === what) ? "to check" : gap.test(said) ? "not found" : "lost");
    out.push(h.pass("three", "Phone, person and size: confirmed, with a page to check, or named as not found", three.every((t) => how(t) !== "lost"), three.map((t) => `${t[0]} ${how(t)}`).join(", ")));
    out.push(h.pass("confirmed", "This public center publishes all three, so at least two of them are confirmed", three.filter((t) => how(t) === "confirmed").length >= 2, three.map((t) => `${t[0]} ${how(t)}`).join(", ")));
    out.push(h.pass("to_check", "What isn't confirmed names its page and says so", site.toCheck.every((c) => /Check the page\.$/.test(c.text) && c.source.url.startsWith("https://")), site.toCheck.map((c) => `${c.what} on ${host(c.source.url)}`).join(", ") || "nothing"));
    out.push(h.pass("gaps", "A missing inspection record is named too", site.fields.history.status !== "unknown" || /Not found: .*inspection record/.test(said), quiet));
    out.push(h.pass("no_authority", "Nobody is presented as the one who may sign", !(site.contacts.length || site.decisionMakers.length) || /doesn’t show who may sign/.test(said)));
    out.push(await links(h, [...(site.sources ?? []), ...known.flatMap(([, f]) => f.sources)].map((x) => x.url)));
    const digits = (t) => t.replace(/\D/g, ""), street = plain(turn.address.split(",")[0]).split(" ").filter((w) => w.length > 2 || /^\d/.test(w));
    out.push(...(await proof(h, "The pages show the address, the contacts, the people and the sizes themselves", [
      ["the address", (site.sources ?? []).map((x) => x.url), (t) => [street[0], street.at(-2) ?? street[0]].every((w) => plain(t).split(" ").includes(w))],
      ...site.contacts.filter((c) => c.kind !== "website").map((c) => [`a ${c.kind}`, c.sources.map((x) => x.url), (t) => (c.kind === "phone" ? digits(t).includes(digits(c.value)) : t.toLowerCase().includes(c.value))]),
      ...site.decisionMakers.map((p) => ["a person", p.sources.map((x) => x.url), (t) => plain(t).includes(plain(p.name.split(" ").at(-1)))]),
      ...site.areas.map((a) => [`${a.sqft} square feet`, a.sources.map((x) => x.url), (t) => sizes(t).has(a.sqft)]),
    ])));
    await at(page, AT.tab("contacts")).click();
    await sleep(600);
    await h.shot(s, `${name}-contacts`, false);
    const shown = await flat(at(page, AT.contacts)), phone = site.contacts.find((c) => c.kind === "phone");
    out.push(h.pass("shown", "The contacts are on the screen, with their page", phone ? shown.includes(phone.value) : /No published|contact/i.test(shown), phone ? "the phone number is shown" : "no phone number was published"));
    out.push(...apart(h, x, [turn.address], 5), await names(s, h));
    return out;
  },

  /** Surveys and audits, a local bid, an award: pages to check, never a finding and never an open bid. */
  async documents(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await tool(s, "field");
    await at(page, turn.bids ? AT.bidDesk : AT.documents).click();
    if (turn.bids) await at(page, AT.local).click();
    await at(page, AT.topic).selectOption(turn.topic);
    await at(page, AT.words).fill(turn.words);
    await at(page, AT.where).fill(turn.where);
    out.push(await priced(s, h, AT.deskPrice));
    const x = await answer(s, "documents", () => at(page, AT.search).click(), h);
    record(h, name, x.calls);
    await sleep(900);
    await h.shot(s, `${name}-found`, false);
    if (x.error) return [...out, h.pass("documents", `${h.ai} found documents`, false, x.error), ...apart(h, x, [], 2)];
    const { documents: docs, warnings, checkedAt } = x.result;
    keep(h, name, { docs, warnings, steps: x.steps });
    memo.found = docs.length;
    out.push(h.pass("documents", `${h.ai} found pages for ${turn.where}`, docs.length > 0, `${docs.length} pages, ${docs.filter((d) => d.gov).length} of them government: ${docs.map((d) => host(d.source.url)).join(", ")}. ${warnings.join(" ")}`));
    out.push(h.pass("official", "A government page is among them, or it says that none is", docs.some((d) => d.gov) || warnings.some((w) => /No government page/.test(w)), docs.filter((d) => d.gov).map((d) => host(d.source.url)).join(", ")));
    out.push(h.pass("candidates", "They are pages to check: no status, no finding, no open bid", docs.every((d) => Object.keys(d).every((k) => ["source", "gov", "cues", "topic"].includes(k)) && !d.cues.some((c) => /\bopen\b/i.test(c))) && warnings.some((w) => /pages to check/.test(w)), docs.flatMap((d) => d.cues).join(", ").slice(0, 300)));
    out.push(h.pass("nobody", "No page about a single patient or resident", !docs.some((d) => /\b(?:resident|patient) (?:#|no|\d)/i.test(d.source.title))));
    out.push(h.pass("checked", "It carries the time of the search, and no page a date that is still to come", Math.abs(Date.now() - Date.parse(checkedAt)) < 15 * 60_000 && docs.every((d) => !d.source.date || d.source.date <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)), checkedAt));
    out.push(await links(h, docs.map((d) => d.source.url)));
    out.push(...(await proof(h, "The pages name the place or the subject", docs.map((d) => [d.source.title.slice(0, 60), [d.source.url], (t) => turn.telling.test(t)]), 0.6)));
    out.push(h.pass("shown", "The pages are in the list", (await count(page, AT.found)) > 0, `${await count(page, AT.found)} rows`));
    out.push(...apart(h, x, [turn.where, turn.words], 2), await names(s, h));
    return out;
  },

  /** Cancel stops the request itself. What was there before stays, and nothing starts again. */
  async cancel(s, name, memo, turn, h) {
    const { page } = s, out = [], before = await count(page, AT.found), from = (await told(page)).length, first = s.calls.length;
    s.expected = true;
    await at(page, AT.where).fill(turn.where);
    await at(page, AT.words).fill(turn.words);
    await at(page, AT.search).click();
    const began = Date.now();
    const steps = async () => (await told(page)).slice(from).filter((m) => m.action === "progress").map((m) => m.text);
    await until(async () => String((await steps()).length), (n) => Number(n) >= (h.live ? 2 : 1), 60_000);
    const seen = await steps();
    await h.shot(s, `${name}-running`, false);
    // One button starts and cancels, and the app takes a second tap right after the first for a double tap.
    await sleep(Math.max(0, 1000 - (Date.now() - began)));
    await at(page, AT.stop).click();
    await sleep(6000);
    await Promise.allSettled(s.pending);
    await h.shot(s, `${name}-stopped`, false);
    // The page also asks agencies in the background. Only the answer to this one search counts here.
    const mine = (await told(page)).slice(from), id = mine.find((m) => m.action === "progress")?.id;
    const calls = s.calls.slice(first), results = mine.filter((m) => m.action === "result" && m.id === id);
    out.push(h.pass("ran", "The search was under way when it was stopped", seen.length > 0, seen.join(" / ")));
    out.push(h.pass("stopped", "The request itself was cut off", calls.some((c) => c.status === 0 || /abort/i.test(c.error ?? "")), calls.map((c) => `${c.status} ${c.error ?? ""}`).join(", ")));
    out.push(h.pass("no_result", "No result came afterwards", !results.some((m) => m.result), results.map((m) => m.error ?? "a result").join(", ")));
    // A request that was already being answered shows up twice: as begun, and as cut off.
    out.push(h.pass("once", "Nothing was asked again by itself", calls.filter((c) => c.status === 200).length <= 1 && calls.length <= 2, `${calls.length} entries`));
    out.push(h.pass("kept", "The pages found before are still there", before > 0 && (await count(page, AT.found)) === before, `${await count(page, AT.found)} of ${before}`));
    out.push(h.pass("again", "It can be searched again", await at(page, AT.search).isEnabled().catch(() => false)));
    s.expected = false;
    return out;
  },
};

/** Whether an outside service answers and permits a browser to read it. It gets three chances. */
export async function opens(ctx, url, origin) {
  for (let i = 0; i < 3; i++) {
    const r = await ctx.request.get(url, { headers: { origin }, timeout: 40_000 }).catch(() => null);
    if (r?.ok()) return !!r.headers()["access-control-allow-origin"];
  }
  return false;
}
