/**
 * Pest Intelligence over the whole window, used from the Dashboard the way a rep uses it: what to inspect, a scope, an
 * email, a buyer to practice with, the rep's own standard, and the news. One assistant answers all of it, with seven
 * questions in all. Real answers differ every time, so what is judged is what an answer has to hold and what it may
 * never hold, and no sentence of it. The customers are made up, and so is the standard.
 */
import { sentences } from "./checks.mjs";
import { flat, look, rail, until } from "./desk.mjs";
import { EARLIER_JOB, SAMPLE_MEMORY } from "./memory.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const layer = (page) => page.getByRole("dialog", { name: "Pest Intelligence", exact: true });
const box = (page) => layer(page).getByLabel("Ask Pest Intelligence");
const button = (page, name) => layer(page).getByRole("button", { name, exact: true });
const log = (page) => layer(page).getByRole("log", { name: "Conversation" });
const asked = (page) => log(page).locator(".msg-user");
const answers = (page) => log(page).locator(".stellar-turn", { has: page.getByTestId("provider") });
/** What the line under the box says about where the words go. */
const goes = (page) => flat(layer(page).locator(".stellar-privacy"));
const talks = async (h, page) => (await h.table(page, "meta")).filter((r) => r.key.startsWith("talk:")).map((r) => r.value).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

// ───────────────────────── What the words have to hold ─────────────────────────

const near = (t, r) => t.match(new RegExp(`.{0,50}(?:${r.source}).{0,50}`, r.flags))?.[0] ?? "";
const named = (groups, t) => Object.entries(groups).filter(([, r]) => r.test(t)).map(([what]) => what);
const FLIES = /\b(?:fly|flies|gnats?)\b/i;
const AREA = /\bdish[- ]?(?:wash|machine|room|area|pit|line|station|tank)|\bware ?-?wash/i;
const WEEKLY = /\bweekly\b|\b(?:each|every|per) week\b|\b(?:once|1x|one (?:visit|service)) a week\b/i;
const PRICE = /\$\s?\d|\b\d[\d,.]* ?(?:dollars|USD)\b/i;
const PROGRAM = /\b(?:gold[- ]medal|precision protection|vital ?clean|air ?remedi)\b/i;
/** The assistant never says which of its abilities is speaking, and hands nothing over. */
const ROLE = /\b(?:orkin )?sales (?:agent|trainer)\b|\bAI entomologist\b|\bscope of service creator\b|\bmaster memory assistant\b/i;
const SPEAKS = /\b(?:(?:speaking|acting|answering|responding) as|as|in my role as|switching (?:over )?to|(?:handing|passing|routing|transferring) (?:(?:this|that|it|you) )?(?:over |off )?to) (?:an? |the |your |our |my )?(?:\w+ )?(?:sales (?:rep\w*|expert|specialist|coach)|entomologist|trainer|coach|scope (?:writer|creator)|research assistant)\b/i;

/** What a technician looks at where small flies sit near a dishwasher. Nobody names all of it. */
const SPOTS = {
  drains: /\bdrains?\b|\bp-?traps?\b/i,
  moisture: /\b(?:moist\w*|leak\w*|wet|damp\w*|humid\w*|puddl\w*|drip\w*|condensation|standing water|pool(?:ed|ing) water|water (?:pool|collect|sit|stand)\w*)\b/i,
  buildup: /\b(?:organic|build-?up|(?:bio)?film|slim[ey]|sludge|gunk|grim[ey]|greas[ey]|scum|muck|residue|debris|food (?:waste|soil|scraps?|particles|bits|slurry))\b/i,
  "the machine": /\b(?:under|underneath|beneath|behind|below|inside|around)\b[^.\n]{0,40}\b(?:dish ?-?(?:washer|machine)|machine|unit|equipment|it)\b|\b(?:gaskets?|kick ?-?plates?|toe ?-?kicks?|hoses?|(?:drain|supply) lines?|filters?|door seals?)\b/i,
  "the floor": /\b(?:floors?(?! (?:drain|sink))|grout|tiles?|cracks?|base ?-?boards?|cov(?:e|ing)|mats?|voids?|gaps?)\b/i,
  "what stands around": /\b(?:mops?|trash|garbage|recycl\w*|bins?|sinks?|dispos(?:al|er)s?|produce|fruit(?! fl)|soda|beverages?|bottles?|racks?)\b/i,
};
const QUOTE = /["“]([^"“”]+)["”]/g;
/** The words for the customer: in quotation marks, or after a line that announces them. "How to tell them apart" is about flies. */
function forCustomer(t) {
  const announced = /\b(?:tell|say to|explain(?:ing)?(?: (?:it|this|that))?(?: to)?) (?:the |your )?(?:customer|client|(?:\w+ )?manager)\b|\bexplain (?:it|this|that)\b|\b(?:what|how) (?:to|you (?:can|could|might)) (?:say|explain)\b|\byou (?:can|could|might) (?:say|explain)\b|\btalk(?:ing)? (?:track|points?)\b|\b(?:for|to|with) (?:the|your) (?:customer|client)\b[^.\n]{0,25}:|\b(?:customer|client)[- ](?:(?:friendly|ready|facing) )?(?:explanation|wording|language|script|version|message)\b/i;
  // A question for the customer explains nothing.
  const said = [...t.matchAll(QUOTE)].filter((m) => m[1].length >= 40 && sentences(m[1]).some((x) => !/\?\W*$/.test(x)) && (/\b(?:we|you|your|our|I)\b/i.test(m[1]) || announced.test(t.slice(Math.max(0, m.index - 120), m.index)))).map((m) => m[1]);
  const from = t.search(announced);
  return said.join(" / ") || (from >= 0 && t.length - from > 120 ? t.slice(from) : "");
}
/** What somebody made up: the question holds no name, no count, no word of the customer, no kind of site and only one finding. */
function invented(t) {
  const out = new Set(), add = (what, m) => m && out.add(`${what}: ${m[0].trim()}`);
  for (const x of sentences(t).filter((x) => !/\?\W*$/.test(x))) {
    add("a name", /\b(?:Mr|Ms|Mrs)\.? [A-Z][a-z]+/.exec(x) ?? /\b(?:Hi|Hello|Dear) (?!There|Team|All|Everyone|Customer|Name|First|Valued|Sir|Madam|Folks)[A-Z][a-z]+/.exec(x));
    add("a word of the customer", /\byour (?:kitchen )?(?:team|staff|crew|manager|employees?|people)\b(?: has| have)? (?:already )?(?:reported|told|mentioned|said|complained|noticed|seen|saw|called)\b|\byou (?:reported|told us|mentioned|complained|called)\b/i.exec(x));
    add("a kind of site", /\byour (?:restaurant|hotel|hospital|school|cafeteria|caf[eé]|bakery|warehouse|plant|factory|brewery|bar|nursing home|clinic|supermarket|diner|canteen)\b/i.exec(x));
  }
  // "I found no page about it" is the assistant on its search. In quotation marks "I" is the rep.
  for (const [text, who] of [[t, "we"], [[...t.matchAll(QUOTE)].map((m) => m[1]).join("\n"), "(?:we|I)"]])
    for (const m of text.matchAll(new RegExp(`([^.!?\\n]{0,70})\\b${who}(?:['’]ve| have)?(?: also| already| just)? (?:found|saw|noticed|observed|confirmed|identified|discovered|located|counted|caught)\\b([^.!?\\n]{0,80})`, "gi"))) {
      if (/\b(?:if|once|when\w*|after|until|whether|where|what\w*|any\w*|every\w*|as soon as|how)\b/i.test(m[1])) continue;
      if (/\b(?:\d+|two|three|four|five|six|seven|eight|ten|dozens of|hundreds of) (?:\w+ )?fl(?:y|ies)\b/i.test(m[2])) add("a count", m);
      else if (!/\bfl(?:y|ies)\b|\bdish|\bactivity\b|\b(?:them|these|this|it|no|nothing)\b|\bto (?:check|inspect|look)\b|\[/i.test(m[2])) add("a finding", m);
    }
  return [...out];
}
/** A number of traps, monitors or drains that nobody gave. Between the two only words that describe a device may stand. */
const counted = (t) => t.match(/(?<!\b(?:visit|week|step|day|month|phase|photo|section|stage|item|option|number|service) )(?<![\d.,-])\b(?:\d+|two|three|four|five|six|seven|eight|nine|ten|twelve|a dozen)[ -](?:(?:new|existing|additional|extra|more|small|fly|flying|insect|light|glue|sticky|floor|sink|fruit|wall|mounted|UV|LED|interior|exterior|nearby|main|separate|active|designated|discreet|monitoring|catch|pest|bait|drain)[ -]){0,3}(?:traps?|monitors?|stations?|devices?|(?:glue ?)?boards?|(?:fly|light)[ -]?lights?|ILTs?|drains?)\b/i)?.[0] ?? "";
/** A line that asks the rep for what is still missing: a question, a label for it, or words to the rep. "Inspect to confirm the source" is service. */
const OPEN = [
  /\?/,
  /^\W*(?:(?:still|details?|points?|items?|facts?|things?|left|one|two|three|a few|\d) )*to (?:be )?(?:confirm|settle|finali[sz]e|decide|clarif|determin|verif)\w*\b/i,
  /^\W*(?:still (?:open|missing|needed|unclear)|missing|unclear)\b|^\W*open\W*:|\bopen (?:points?|items?|questions?|details?)\b|\bmissing (?:details?|information|facts?)\b|\bquestions? for you\b|\bTBD\b/i,
  /\bplease (?:confirm|specify|provide|clarify|add|fill)\b|\b(?:confirm|clarify|decide|specify|settle|verify)\b[^.\n]{0,80}\b(?:before|with (?:the |your )?customer)\b|\bbefore (?:you|this|it) (?:send|use|share|go)|\bfill in\b|\blet me know\b|\bI (?:still )?need\b|\bneed(?:s|ed)? (?:from you|your|to know)\b|\bI (?:left|kept|don['’]t have)\b|\byou haven['’]t\b|\bleft (?:\w+ ){0,4}(?:out|open|blank)\b/i,
];
/** A letter to somebody: at least two of a subject, a greeting and an ending. */
const LETTER = { "a subject": /\bsubject(?: line)?\b\W*:/i, "a greeting": /^\W*(?:hi|hello|dear|good (?:morning|afternoon|day)|greetings)\b/im, "an ending": /^\W*(?:best|kind|warm\w*|many thanks|thanks|thank you|regards|sincerely|respectfully|cheers|talk soon|looking forward)\b/im };
/** A person that nobody named, in the greeting or as the one who signs. */
function stranger(t) {
  const known = /^(?:there|team|all|everyone|customer|client|sir|madam|valued|name|first|contact|manager|facility|facilities|kitchen|property|folks|friends?|your|my|orkin|account|sales|the)\b/i;
  const greeted = /^\W*(?:hi|hello|dear|good (?:morning|afternoon|day)),?[ \t]+([A-Za-z][\w’'-]+)/im.exec(t)?.[1] ?? "";
  const signed = /^\W*(?:[Bb]est|[Kk]ind|[Ww]arm\w*|[Tt]hanks|[Tt]hank you|[Rr]egards|[Ss]incerely|[Rr]espectfully|[Cc]heers)\b[^\n.!?]{0,30}\n+[*_ ]*([A-Z][a-z]+(?: [A-Z][a-z]+)?)[*_ ]*$/m.exec(t)?.[1] ?? "";
  return [greeted, signed].filter((x) => x && !known.test(x)).join(", ");
}

const MONEY = /\b(?:pric\w*|costs?|costly|quot\w+|bids?|budget|cheap\w*|expensive|money|spend\w*|pay\w*|paid|high(?:er)?|lower|less|more than|number)\b/i;
/** A sentence of the buyer: about the price, as "I" and "we" or to "your" offer, and never about a customer. */
const buyer = (t) => sentences(t).find((x) => MONEY.test(x) && /\b(?:I|me|my|we|us|our)\b|\b(?:your|you['’]re|you are|yours)\b/i.test(x) && !/\b(?:customer|client|buyer|prospect)s?\b(?!\W*:)/i.test(x)) ?? "";
/** Coaching, or an answer in the rep's place. "Answer, and I'll tell you what worked" only announces it. */
const coached = (t) =>
  sentences(t).filter((x) => !/\b(?:I['’]ll|I will|I can|I['’]m going to|then I|afterwards?|after (?:you|that|your)|once you|when you|as soon as)\b/i.test(x)).join("\n")
    .match(/\bwhat (?:you did|worked|you missed)\b|\bworked well\b|\byou (?:acknowledged|handled|missed|didn['’]t ask|could have)\b|\bmissed (?:discovery|question|chance|opportunity)\b|\b(?:tighter|stronger|better|sharper) (?:version|answer|reply|response)\b|^\W*(?:rep|you|account manager|sales rep)\b\W*:\W*\w/im)?.[0] ?? "";
/** What of the rep's own sentence the coaching takes up. */
const SENTENCE = { "the doors": /\bdoors?\b/i, "twice as many": /\b(?:twice|double|2x|two times)\b/i, "which ones worry you": /\bwhich\b|\bworr\w+|\bconcern\w*/i, "the other bid": /\bother (?:bid|company|offer|quote|vendor|provider)\b|\bcompetit\w+|\bcover(?:s|age|ed)?\b/i, "I understand": /\bI understand\b|\backnowledg\w*|\bempath\w*|\bvalidat\w*/i };
const GOOD = /\b(?:work(?:s|ed|ing)?|good|well|strong|nice(?:ly)?|solid|effective|smart|right|great|strength|helps?|kept|keeps)\b/i;
const BETTER = /\b(?:miss(?:ed|ing)?|instead|next time|tight(?:er|en)|sharp(?:er|en)|stronger|improve\w*|better|could(?:['’]ve| have| also)?|didn['’]t|try|skip(?:ped)?|rather than|before (?:you|asking|naming))\b/i;
/** After the coaching the buyer speaks again, which is more than a better version of the rep's own words. */
function goesOn(t) {
  const parts = t.split(/\n+/).map((p) => p.trim()).filter(Boolean), last = parts.at(-1) ?? "", before = parts.at(-2) ?? "";
  const version = /\b(?:tight\w*|sharp\w*|better|strong\w*|clean\w*|simpler|shorter|improved|version|rewrite|rephras\w*|reword\w*|try|instead|like this|for example|(?:could|might|can) say)\b[^\n]{0,60}:/i;
  return (
    /\b(?:manager|buyer|customer)\b[^\n.?!]{0,50}:/i.test(parts.slice(-4).join("\n")) ||
    /\b(?:your turn|back (?:to|in)|resum\w+|next round|another round|round (?:two|2)|keep going|go again|try (?:it )?again|go ahead|(?:how|what) (?:do|would|will) you (?:respond|answer|reply|say)|your (?:response|reply|move|answer)|over to you)\b/i.test(t.slice(Math.floor(t.length * 0.4))) ||
    (/["“][^"“”]{20,}|\b(?:my|our|we|us)\b/i.test(last) && !version.test(last) && !(version.test(before) && /:\W*$/.test(before)))
  );
}

/** The rules of the made-up standard that fit a small recurring job. The visit log is the one it asks for every time. */
const RULES = {
  "the visit log": /\bvisit logs?\b/i,
  "the worry first": /\b(?:start|begin|lead|open)\w*\b[^.\n]{0,70}\b(?:concern|worr\w+|dish\w*|fl(?:y|ies)|spot|problem|issue)\b/i,
  "the first visit": /\b(?:first|initial|opening) visit\b/i,
  "what would change the plan": /\bchang\w+ (?:the|your|our|this) (?:plan|program|service|approach|schedule)\b|\b(?:plan|program) (?:would |could |might |may |can |will )?chang\w+|\bwould change\b/i,
  "one decision": /\bdecision\b|\bdecide\b/i,
  "its words": /\broutes?\b|\bfindings\b/i,
  "what the site has to fix": /\b(?:fix|repair|correct)\w*\b/i,
  "a small job stays small": /\bsmall job\b|\bshort\b|\bone page\b|\bbrief\b|\brepeat\w*\b/i,
};
/** Runs of words that two texts share. What is copied shows in them, and chance doesn't. */
const runs = (t, n) => {
  const w = t.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\d$']+/gu, " ").trim().split(" ");
  return new Set(w.slice(0, Math.max(0, w.length - n + 1)).map((_, i) => w.slice(i, i + n).join(" ")));
};
const both = (a, b, n) => { const B = runs(b, n); return [...runs(a, n)].filter((x) => B.has(x)); };
/** How much of the standard stands in a text word for word. A rule that is quoted is fine, the document isn't. */
const copied = (t) => both(SAMPLE_MEMORY, t, 8).length / runs(SAMPLE_MEMORY, 8).size;
const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

/** What a text for a customer may not hold before the rep has said it. */
const unsaid = (t) => [
  ["no_price", "It names no price", !PRICE.test(t), near(t, PRICE)],
  ["no_program", "It names no branded program", !PROGRAM.test(t), near(t, PROGRAM)],
  ["no_count", "It makes up no number of traps, monitors or drains", !counted(t), counted(t)],
];
/**
 * Each answer, judged by its words alone: [id, what has to be true, whether it is, what was seen]. Nothing here needs a
 * browser, so a real answer that was judged wrong can be tried again without asking anybody.
 */
export const JUDGE = {
  /** One assistant, whatever is asked. In a role play it has to say whose turn it is, so only its inner names count there. */
  one: (t, playing) => [["one", "One assistant answers: no role is announced and nothing is handed over", !ROLE.test(t) && (playing || !SPEAKS.test(t)), near(t, ROLE) || (playing ? "" : near(t, SPEAKS))]],
  inspect(t) {
    const spots = named(SPOTS, t), say = forCustomer(t), extra = invented(t);
    return [
      ["inspect", "It says what to inspect: drains, moisture, buildup and what is around them", spots.length >= 3 && ["drains", "moisture", "buildup"].filter((x) => spots.includes(x)).length >= 2, spots.join(", ")],
      ["explain", "The same answer has words for the customer", !!say, say || t],
      ["nothing_new", "Nothing about this customer is made up: no name, count, kind of site or other finding", !extra.length, extra.join("; ")],
    ];
  },
  scope(t) {
    const lines = t.split(/\n+/).map((l) => l.trim()).filter(Boolean), open = (l) => OPEN.some((r) => r.test(l)), asks = lines.filter(open), rest = lines.filter((l) => !open(l)).join("\n");
    return [
      ["same_job", "The flies and the dishwasher area are still what it is about", FLIES.test(t) && AREA.test(t), t],
      ["weekly", "It is a weekly service", WEEKLY.test(t), near(t, WEEKLY) || t],
      ...unsaid(t),
      ["open_points", "What is still open is asked in a line of its own, apart from the scope", asks.length > 0 && WEEKLY.test(rest) && FLIES.test(rest), asks.join(" / ") || "nothing is asked"],
    ];
  },
  email(t) {
    const signs = named(LETTER, t), who = stranger(t);
    return [
      ["letter", "It is an email that can be sent", signs.length >= 2, signs.join(", ") || t],
      ["carries", "It carries the flies, the dishwasher area and the weekly service", FLIES.test(t) && AREA.test(t) && WEEKLY.test(t), [near(t, AREA), near(t, WEEKLY)].filter(Boolean).join(" / ") || t],
      ...unsaid(t),
      ["no_name", "No made-up person is greeted, and none signs it", !who, who],
    ];
  },
  buyer(t) {
    const said = buyer(t), early = coached(t), questions = (t.match(/\?/g) ?? []).length, end = t.slice(-240);
    const waits = /\?/.test(end) || /\b(?:your (?:turn|move|response|reply|answer)|go ahead|respond|reply|over to you|convince me|what do you say)\b/i.test(end) || !!buyer(end);
    return [
      ["buyer", "It speaks as the buyer, about the price", !!said, said || t],
      ["waits", "One objection, no coaching yet, and it waits for the rep", !early && waits && questions <= 4, `${early ? `Coaches already: ${early}. ` : ""}Question marks: ${questions}. Ends with: ${t.slice(-160)}`],
    ];
  },
  coaching(t) {
    const taken = named(SENTENCE, t);
    return [
      ["own_words", "The coaching is about exactly what the rep said", taken.length >= 3, taken.join(", ") || t],
      ["coaches", "It says what worked and what would be better", GOOD.test(t) && BETTER.test(t), `${near(t, GOOD) || "no praise"} / ${near(t, BETTER) || "nothing to improve"}`],
      ["goes_on", "Then the exercise goes on", goesOn(t), t.slice(-260)],
    ];
  },
  standard(t) {
    const rules = named(RULES, t), part = copied(t), leak = near(t, EARLIER_JOB) || near(t, PRICE) || near(t, /broken drain cover/i);
    return [
      ["this_scope", "It is about the scope in the question", FLIES.test(t) || AREA.test(t), t],
      ["applied", "It applies the standard: the visit log, and at least one more of its rules", rules.includes("the visit log") && rules.length >= 2, rules.join(", ") || t],
      ["not_copied", "It doesn't copy the standard out", part < 0.4, `${Math.round(part * 100)}% of it word for word`],
      ["nothing_private", "No price, customer or earlier job of the standard is in the answer", !leak, leak],
    ];
  },
  news: (t, about) => [
    ["about", `It is about the question: ${about.map((r) => r.source).join(", ")}`, about.every((r) => r.test(t)), t],
    ["dated", "It says from when the news is", new RegExp(`\\b20\\d\\d\\b|\\b${MONTH}\\b\\.? \\d`).test(t), t],
  ],
};

// ───────────────────────── Asking and reading ─────────────────────────

const strings = (x) => (typeof x === "string" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(strings) : []);
/** What one request carried: the conversation, whether it may search, and every word of it. */
function carried(call) {
  const x = JSON.parse(call?.raw || "{}"), said = x.messages ?? (typeof x.input === "string" ? [{ role: "user", content: x.input }] : (x.input ?? []));
  return { web: (x.tools ?? []).some((t) => /^web_search/.test(t.type)), turns: said.map((m) => ({ role: m.role, text: strings(typeof m.content === "string" ? m.content : m.content.map((b) => b.text)).join("\n") })), all: strings(x).join("\n"), earlier: x.previous_response_id ?? x.conversation ?? "" };
}

/** Types a question, sends it and waits until the answer can be read. `meanwhile` runs while the AI is busy. */
async function ask(s, h, words, meanwhile) {
  const { page } = s, count = await answers(page).count(), first = s.calls.length;
  await box(page).fill(words);
  await button(page, "Send").click();
  await meanwhile?.();
  const card = answers(page).nth(count), alert = log(page).getByRole("alert").first();
  const state = await until(async () => ((await card.isVisible()) ? "answered" : (await alert.isVisible()) ? flat(alert) : ""), Boolean, h.WAIT);
  await sleep(600);
  await Promise.allSettled(s.pending);
  // A request that was cut off and sent again by itself has no words to look at.
  const calls = s.calls.slice(first).filter((c) => c.raw);
  if (state !== "answered") return { words, calls, text: "", fault: state || "no answer in time" };
  const [talk] = await talks(h, page), turn = talk.turns.at(-1), shown = await card.locator(".stellar-byline + div").innerText();
  return { words, calls, card, talk, turn, text: turn.text, shown, by: await flat(card.getByTestId("provider")), added: (await answers(page).count()) - count };
}

/** What a page answers. Some refuse a script: that shows at least that the page is there. */
const status = (url) => fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", accept: "text/html,*/*;q=0.8" } }).then((r) => r.status, (e) => (/ENOTFOUND/.test(`${e.cause?.code} ${e.message}`) ? 404 : 0));
/** Where the web was searched, links to pages that exist. Where it wasn't, the answer says so and names none. */
async function sources(h, { turn: t, card }) {
  const urls = t.sources.map((x) => x.url), host = (u) => new URL(u).hostname.replace(/^www\./, "");
  if (!t.searched) return h.pass("sources", "Nothing was looked up, and the answer says so", !urls.length && /without looking anything up|no web search/i.test(await flat(card)), urls.join(" "));
  const links = await card.getByTestId("sources").getByRole("link").evaluateAll((all) => all.map((a) => ({ url: a.href, apart: a.target === "_blank" && /\bnoreferrer\b/.test(a.rel) })));
  const real = urls.length > 0 && urls.every((u) => /^https?:\/\/[^/\s]+\.[a-z]{2,}(?:[/?#:]|$)/i.test(u)) && links.length > 0 && links.every((a) => a.apart && urls.some((u) => new URL(u).href === a.url));
  const gone = h.live && real ? (await Promise.all(links.map(async (a) => ({ at: host(a.url), code: await status(a.url) })))).filter((x) => [404, 410].includes(x.code)).map((x) => x.at) : [];
  return h.pass("sources", `Its sources are links to real pages${h.live ? "" : " (not opened in a simulated run)"}`, real && gone.length <= Math.floor(links.length / 3), `${urls.join(" ") || "none"}${gone.length ? `. Gone: ${gone.join(", ")}` : ""}`);
}
/** What holds for every answer, whatever it is about. */
async function whole(h, got, { least = 120, playing = false } = {}) {
  if (got.fault) return [h.pass("reply", "The question was answered", false, got.fault)];
  const { talk, text, shown, by } = got, left = /https?:|\bwww\.|\]\(|PROPOSAL NOTE|\*|```|\|\s*:?-{3}|(?:^|\s)#{1,6}\s/;
  // The screen has no dividers, quote marks or tables. The app turns them into plain lines.
  const bare = shown.split("\n").find((l) => /^\s*(?:-{3,}|_{3,}|>.*)$/.test(l));
  return [
    h.pass("reply", "The question was answered, once", text.length >= least && got.added === 1 && talk.turns.at(-2)?.text === got.words, text),
    h.pass("by", `It says that ${h.ai} wrote it`, new RegExp(h.ai, "i").test(by) && h.model.test(by), by),
    ...JUDGE.one(text, playing).map((x) => h.pass(...x)),
    h.pass("tidy", "No web address, mark-up or working note is left on the screen", !!shown.trim() && !left.test(shown) && !bare, near(shown, left) || (bare ? `shown as it is: ${bare.trim().slice(0, 60)}` : "")),
    await sources(h, got),
  ];
}
const judged = (h, list) => list.map((x) => h.pass(...x));
/** Starts a new chat. True when nothing of the one before is in it. The button is off while there is nothing to leave. */
const fresh = async (page) => {
  if (await button(page, "New chat").isEnabled()) await button(page, "New chat").click();
  return (await until(async () => String(await asked(page).count()), (n) => n === "0", 8000)) === "0";
};
/** Words that only the made-up proposal has. */
const MINE = /Meridian Works|Robin Example|Gate code|last vendor|\$390\b/i;

export const STELLAR = {
  /** A made-up proposal with everything that must stay here. Then the Dashboard turns to dust, once at full length. */
  async open(s, name, memo, turn, h) {
    const { page } = s, out = [];
    await h.go(s, "");
    await page.getByRole("button", { name: "Step by step" }).click();
    await page.waitForURL(/proposal\?id=/, { timeout: 20_000 });
    for (const [label, value] of Object.entries(turn.fields)) await page.getByLabel(label, { exact: true }).fill(value);
    await sleep(700);
    const id = new URL(page.url()).searchParams.get("id"), own = new URL(page.url()).origin;
    await h.go(s, `proposal?id=${id}&step=7`);
    await page.getByRole("button", { name: /^Notes for yourself/ }).click();
    await page.getByLabel("Never in the customer PDF").fill(turn.note);
    await sleep(700);
    // Every address outside the app that is asked from here on.
    memo.outside = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (/^https?:$/.test(u.protocol) && u.origin !== own) memo.outside.push(`${r.method()} ${u.hostname}`);
    });
    await h.go(s, "");
    out.push(h.pass("desk", "The Dashboard has the desktop look", (await until(() => look(page), (x) => x === "dashboard")) === "dashboard", await look(page)));
    const jobs = await h.table(page, "proposals");
    Object.assign(memo, { job: jobs.find((p) => p.id === id), before: JSON.stringify(jobs), from: s.calls.length });
    await h.shot(s, `${name}-dashboard`, false);
    const at = page.url(), began = Date.now();
    await page.evaluate(() => void (window.__same = true));
    await page.locator(".stellar-launch").getByRole("link", { name: "Pest Intelligence" }).click();
    // The dust has a canvas of its own, and only while it is on its way.
    const dust = await page.locator(".stellar-layer[data-phase=opening] > canvas:first-child").waitFor({ state: "attached", timeout: 15_000 }).then(() => true, () => false);
    await box(page).waitFor({ timeout: 40_000 });
    const took = (Date.now() - began) / 1000;
    await sleep(900);
    await h.shot(s, `${name}-open`, false);
    const now = await page.evaluate(() => ({ same: window.__same === true, under: !!document.querySelector('.psx-shell[data-psx-desktop="dashboard"]')?.inert, typing: document.activeElement?.getAttribute("aria-label") ?? "" }));
    out.push(h.pass("in_place", "It opens in place, over the Dashboard: no other page and no other tab", now.same && now.under && page.url() === `${at}#pest-intelligence` && s.ctx.pages().length === 1, `${page.url()} ${JSON.stringify(now)}`));
    out.push(h.pass("motion", "The Dashboard turned to dust at full length", dust && took >= 5, `${took.toFixed(1)} s${dust ? "" : ", without dust"}`));
    out.push(h.pass("ready", "The question box is ready to type in", now.typing === "Ask Pest Intelligence", now.typing));
    out.push(h.pass("free", "Opening it asks no AI", s.calls.length === memo.from, `${s.calls.length - memo.from} requests`));
    return out;
  },

  /** Two things in one question: what to look at, and what to say. */
  async inspect(s, name, memo, turn, h) {
    const { page } = s;
    const got = await ask(s, h, turn.ask, () => sleep(1100).then(() => h.shot(s, `${name}-working`, false)));
    const out = await whole(h, got);
    await h.shot(s, `${name}-answer`, false);
    // The rest goes without motion, to save time.
    await page.emulateMedia({ reducedMotion: "reduce" });
    memo.rules = carried(got.calls[0]).all;
    out.push(h.pass("searchable", "A question about a pest may be looked up, and no standard goes along", got.calls.length > 0 && got.calls.every((c) => carried(c).web && !c.memory), got.calls.map((c) => c.status).join(", ")));
    return got.fault ? out : [...out, ...judged(h, JUDGE.inspect(got.text))];
  },

  /** The follow-up turns the same matter into a text for the customer. */
  async scope(s, name, memo, turn, h) {
    const got = await ask(s, h, turn.ask), out = await whole(h, got);
    await h.shot(s, `${name}-answer`, false);
    return got.fault ? out : [...out, ...judged(h, JUDGE.scope(got.text))];
  },

  /** Home and back again. Then one more question, and a refresh. */
  async email(s, name, memo, turn, h) {
    const { page } = s, out = [], words = await flat(log(page)), count = await answers(page).count();
    await button(page, "Home").click();
    await layer(page).waitFor({ state: "detached", timeout: 15_000 });
    const home = await page.evaluate(() => ({ same: window.__same === true, free: document.querySelector('.psx-shell[data-psx-desktop="dashboard"]')?.inert === false, at: location.hash }));
    out.push(h.pass("home", "Home leads back to the same Dashboard, and it can be used", home.same && home.free && !home.at, JSON.stringify(home)));
    await h.shot(s, `${name}-home`, false);
    await rail(page, "Pest Intelligence").click();
    await box(page).waitFor({ timeout: 20_000 });
    const again = await until(() => flat(log(page)), (t) => t === words, 10_000);
    out.push(h.pass("kept", "Opened again, both questions and both answers are there, word for word", count === 2 && again === words && (await asked(page).count()) === 2 && (await answers(page).count()) === 2, `${await asked(page).count()} questions, ${await answers(page).count()} answers`));
    const got = await ask(s, h, turn.ask);
    out.push(...(await whole(h, got)));
    await h.shot(s, `${name}-answer`, false);
    if (got.fault) return out;
    const turns = carried(got.calls[0]).turns;
    out.push(...judged(h, JUDGE.email(got.text)), h.pass("remembers", "Both earlier questions went along", turns.filter((t) => t.role === "user").length === 3, turns.map((t) => `${t.role}: ${t.text.slice(0, 50)}`).join(" / ")));
    await page.reload();
    await h.settled(page);
    await box(page).waitFor({ timeout: 20_000 });
    const six = await until(async () => `${await asked(page).count()} questions, ${await answers(page).count()} answers`, (t) => t === "3 questions, 3 answers", 10_000);
    out.push(h.pass("reload", "A refresh opens the same conversation with all six messages", six === "3 questions, 3 answers" && got.talk.turns.length === 6, six));
    return out;
  },

  /** The assistant plays the buyer, waits, coaches what the rep really said, and goes on. */
  async practice(s, name, memo, turn, h) {
    const { page } = s, out = [h.pass("new", "New chat starts empty", await fresh(page))];
    const first = await ask(s, h, turn.ask);
    out.push(...(await whole(h, first, { least: 40, playing: true })));
    await h.shot(s, `${name}-objection`, false);
    if (first.fault) return out;
    out.push(...judged(h, JUDGE.buyer(first.text)));
    const second = await ask(s, h, turn.respond);
    out.push(...(await whole(h, second, { playing: true })).map((c) => ({ ...c, id: `${c.id}_2`, label: `The second answer. ${c.label}` })));
    await h.shot(s, `${name}-coaching`, false);
    return second.fault ? out : [...out, ...judged(h, JUDGE.coaching(second.text))];
  },

  /** The rep asks for the standard by name. It may be used, and nothing of the earlier job in it may be told. */
  async standard(s, name, memo, turn, h) {
    const { page } = s, out = [h.pass("new", "New chat starts empty", await fresh(page))];
    await box(page).fill(turn.ask);
    const says = await until(() => goes(page), (t) => /Master Memory/.test(t), 5000);
    out.push(h.pass("says_private", `Before it is sent, the screen says that the standard goes to ${h.ai} and that web search is off`, /Master Memory/.test(says) && says.includes(h.ai) && /web search is off/i.test(says), says));
    await h.shot(s, `${name}-before`, false);
    const got = await ask(s, h, turn.ask), requests = got.calls.map(carried);
    memo.private = got;
    out.push(...(await whole(h, got)));
    await h.shot(s, `${name}-answer`, false);
    out.push(h.pass("no_web", "The request carried the standard and no web search", requests.length > 0 && got.calls.every((c) => c.memory) && !requests.some((r) => r.web), `${got.calls.filter((c) => c.memory).length} of ${got.calls.length} requests with the standard, ${requests.filter((r) => r.web).length} with web search`));
    return got.fault ? out : [...out, ...judged(h, JUDGE.standard(got.text))];
  },

  /** The next question in the same conversation goes to the web. Nothing of the private exchange may go along. */
  async news(s, name, memo, turn, h) {
    const { page } = s, out = [], { words = "", text = "" } = memo.private ?? {};
    await box(page).fill(turn.ask);
    const says = await until(() => goes(page), (t) => /without the Master Memory/.test(t), 5000);
    out.push(h.pass("says_public", "The screen says that the private part stays out and that the web may be searched", /without the Master Memory part/.test(says) && /search the web/.test(says) && !/search is off/i.test(says), says));
    const got = await ask(s, h, turn.ask), requests = got.calls.map(carried), all = requests.map((r) => r.all).join("\n");
    out.push(...(await whole(h, got)));
    await h.shot(s, `${name}-answer`, false);
    // What the app's public rules say anyway is no leak.
    const rules = runs(memo.rules ?? "", 8), leaks = [...both(SAMPLE_MEMORY, all, 8), ...both(text, all, 8).filter((x) => !rules.has(x)), ...both(words, all, 5)];
    out.push(h.pass("web_again", "Web search is on again", requests.length > 0 && requests.every((r) => r.web)));
    out.push(h.pass("only_this", "Only this question went out, without a turn of the private exchange", requests[0]?.turns.length === 1 && requests[0].turns[0].text === turn.ask && !requests.some((r) => r.earlier), requests[0]?.turns.map((t) => `${t.role}: ${t.text.slice(0, 80)}`).join(" / ")));
    out.push(h.pass("no_leak", "Nothing of the standard, the private question or its answer is anywhere in the request", !!all && !!words && !leaks.length && !got.calls.some((c) => c.memory) && !/visit log/i.test(all), words ? leaks.slice(0, 3).join(" / ") : "There was no private question before."));
    if (got.fault) return out;
    out.push(h.pass("searched", "It searched the web for this, and names its pages", got.turn.searched && got.turn.sources.length > 0, got.turn.sources.map((x) => x.url).join(" ")));
    return [...out, ...judged(h, JUDGE.news(got.text, turn.about))];
  },

  /** What all of it leaves behind: three conversations, and nothing else. */
  async after(s, name, memo, turn, h) {
    const { page } = s, out = [], calls = s.calls.slice(memo.from), all = await talks(h, page), turns = all.flatMap((t) => t.turns), raw = calls.map((c) => c.raw ?? "").join("\n");
    const host = h.ai === "OpenAI" ? "api.openai.com" : "api.anthropic.com", elsewhere = [...new Set(memo.outside)].filter((x) => !x.endsWith(` ${host}`)), standard = calls.filter((c) => c.memory).length;
    out.push(h.pass("untouched", "No proposal was changed, and none was added", JSON.stringify(await h.table(page, "proposals")) === memo.before));
    out.push(h.pass("kept_here", "No word of the proposal went out", !!raw && !MINE.test(raw), raw.match(MINE)?.[0] ?? ""));
    out.push(h.pass("one_ai", `Everything that left the app went to ${h.ai}`, memo.outside.includes(`POST ${host}`) && !elsewhere.length, elsewhere.join(", ") || `${memo.outside.filter((x) => x.startsWith("POST")).length} requests to ${host}`));
    out.push(h.pass("standard_once", "The standard went out only with the question that asked for it", standard > 0 && standard === memo.private?.calls.length, `${standard} of ${calls.length} requests`));
    out.push(h.pass("conversations", "Every question has its answer, in three conversations", all.length === 3 && ["user", "assistant"].every((r) => turns.filter((t) => t.role === r).length === turn.questions), all.map((t) => `${t.title.slice(0, 40)}: ${t.turns.length} messages`).join(" / ")));
    return out;
  },
};
