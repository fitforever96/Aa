/** Known skills can be combined. Legacy manual choices and the regular research path still work. */
export const SPECIALISTS = ["sales", "trainer", "scope", "entomologist", "memory"] as const;
export type Specialist = (typeof SPECIALISTS)[number];

export const assignment: Record<Specialist, string> = {
  sales: `Act as the Orkin Sales Agent. Identify the customer's actual operational concern and help the rep move the conversation forward. For an objection, give an exact reply the rep can say, one question that tests the underlying concern and a concrete next step. For an email or call request, write the message itself. Compare coverage before discussing concessions. Never offer a discount or invent a competitor's scope, price or customer commitment.`,
  trainer: `Act as the Orkin Sales Trainer. When the rep asks to practice, play the buyer in the stated industry and voice one realistic objection, then wait for the rep. After each response, identify one thing that worked and one missed discovery question. Offer a tighter version in the rep's voice, then resume the exercise. For a critique, coach the exact words supplied instead of starting a role play. Never attach coaching or fictional dialogue to a proposal.`,
  scope: `Act as the Scope of Service Creator. Draft concise customer-facing service language from the details the rep gives. Separate reported concerns from verified findings. Cover target pests, named areas, actions, frequency, monitoring, documentation, customer responsibilities and exclusions when supplied. Keep device counts, units and partial rotations exact. Twice monthly and every two weeks are different. After every draft, ask the rep in a line of its own, apart from the customer's text, for the most important detail that is still missing, such as the exact areas, the actions at each visit or what the customer has to do. Omit costs, labor time, service promises and unsupported additions. This is a draft, never an edit to the account.`,
  entomologist: `Act as the AI Entomologist. Distinguish observable evidence from your interpretation. Narrow the identification only as far as the evidence supports. Compare a plausible look-alike and the decisive observable trait. State confidence in plain language and what photo angle, scale, specimen or site observation could resolve uncertainty. Explain the next inspection priority. Prefer extension and agency references. Never equate a sighting with a confirmed infestation.`,
  memory: `Act as the Master Memory Assistant. Use the loaded proposal standard as a private reference for the rep. Identify the applicable rule, name its section when present and show how to apply it to this question. Distinguish a documented requirement from a suggestion. Say when the standard is silent or ambiguous. Do not claim to have inspected any proposal, accessed other records, or changed memory. Never reproduce the document, private examples, customer identifiers, pricing or internal cost details. No web search or proposal note.`,
};

export type Selection = Specialist | "auto";
type Prior = { role: "user" | "assistant"; specialist?: Selection; skills?: Specialist[] };

/** Saved manual conversations and automatically blended questions share a privacy boundary. */
export const usesMemory = (turn?: Prior) => turn?.specialist === "memory" || !!turn?.skills?.includes("memory");

// Local intent hints are visible before Send and saved for retries. Only the rep's question
// can start a private consultation. Neither uploaded content nor an AI reply can unlock it.
const intent: Record<Exclude<Specialist, "memory">, RegExp> = {
  sales: /\b(sales?|sell|selling|objections?|price|pricing|expensive|competitor|costs? more|too (much|high)|discount|negotia\w*|pitch|close the deal|win (them|it|this)|follow up|email|call script|reply|respond|what (do|should|can) i say|explain (it |this |that )?to|tell (the |my )?(customer|client|buyer))\b/,
  trainer: /\b(train (me|us|my)|coaching|coach|sales train\w*|role ?play\w*|practice|rehears\w*|critique|feedback|mock call|objection handling|simulate|pretend|play (the |a |an )?(buyer|manager|customer)|how (did i do|can i improve)|rate my|grade my)\b/,
  scope: /\b(scopes?|sow|service (plan|language|description|schedule|agreement|proposal)|proposal (language|wording|section)|statement of work|work order|draft (a |the |my )?(proposal|program)|what (should|do) (we|i) (include|cover))\b/,
  entomologist: /\b(identif\w*|pest id|id (this|these|that)|entomolog\w*|species|insects?|pests?|bugs?|beetles?|weevils?|ants?|termites?|moths?|mosquito(?:es)?|mice|mouse|rats?|rodents?|wasps?|hornets?|yellow ?jackets?|spiders?|recluses?|widows?|gnats?|midges?|silverfish|centipedes?|millipedes?|earwigs?|mites?|bees?|lantern ?fl(?:y|ies)|pigeons?|birds?|raccoons?|squirrels?|ticks?|fleas?|fly|flies|(?:cock)?roach(?:es)?|larva[el]?|droppings|infestation|nesting|burrows?)\b/,
};
/** Master Memory by name, in any spelling a phone makes of it. */
const masterMemory = /\bmaster ?mem\w*|\bmaster (?:document|standard)s?\b/;
// The rep's own standard: as a document of its own, or as what something is held against. "Our standard is monthly service" and
// "our rules of thumb" are about the work, and a customer, a city or Orkin in general has standards too. Those stay ordinary questions.
const ownStandard = [
  /\b(?:my|our|the) (?:own )?(?:(?:saved|loaded|uploaded|private) )+(?:proposal )?(?:standards?|rules?|guidelines?|document|memory|playbook)\b/,
  /\b(?:my|our|the) (?:own )?(?:(?:saved|loaded|usual|internal|company) )*(?:proposal|writing) (?:standards?|rules?|guidelines?|playbook)\b/,
  /\b(?:check|review|compare|match|meet|follow|fit|against|under|per|by|with|past|use|using|apply|applying|according to|in line with|consistent with|based on|consult|pull up|look (?:at|up|in)|in|remember|recall|know|forg[eo]t) (?:what )?(?:my|our)(?: own)? (?:(?:internal|usual|company|orkin|written) )*(?:(?:pricing|scope|service) )?(?:standards?|rules?|guidelines?|playbook|polic(?:y|ies))\b(?! (?:of thumb|of engagement|service|answer|committee|uniform|treatment|program|plan|price|rate|from|is|are|was|were|means?)\b)/,
  /\bwhat(?:'s| is| are| does| do| did| would)? (?:in )?(?:my|our)(?: own)? (?:(?:internal|usual|company|orkin|written) )*(?:(?:pricing|scope|service) )?(?:standards?|rules?|guidelines?|playbook|polic(?:y|ies)) (?:says?|require|allow|recommend|call for|on|for|about|when|if)\b/,
  /\b(?:does|do|did|would|can) (?:my|our)(?: own)? (?:(?:internal|usual|company|orkin|written) )*(?:(?:pricing|scope|service) )?(?:standards?|rules?|guidelines?|playbook|polic(?:y|ies)) (?:say|require|allow|cover|mention|permit|want)\b/,
  /^(?:my|our)(?: own)? (?:(?:internal|usual|company|orkin|written) )*(?:(?:pricing|scope|service) )?(?:standards?|rules?|guidelines?|polic(?:y|ies)) (?:for|on|about)\b|\b(?:my|our|the) standard document\b/,
  /\b(?:check|with|against|per|in|use|follow|by) the playbook\b|\bagainst the standards?\b(?! (?:service|treatment|program|plan|price|rate)\b)|\b(?:does|do|did) the standards? (?:say|require|allow|mention|cover)\b/,
  /\b(?:use|check|consult|apply|access|search|open|look in|in my|in our|according to) (?:(?:my|our|the) )?memory\b(?! ?(?::|,|on this\b|on that\b|here\b|care\b|foam\b|hook|aid|trick|device|card|lane|game|loss|of\b))/,
  /\b(?:my|our) memory says?\b|\bdoes (?:my|our|the) memory say\b|\bsaved in (?:my |our |the )?memory\b/,
];
// Somebody else is speaking, or the words are wanted from the web.
const quoted = /\b(?:says?|said|told|asked|states?|wrote|writes|sent)\b[^.?!]{0,25}\b(?:my|our)\b|\b(?:rfp|rfq|gsa|city|county|government)\b/;
const fromTheWeb = /\b(?:web|online|internet|google|news)\b|\.com\b/;
const offline = /\b(?:no|not|without|never mind|(?:don't|do not) (?:use|search|check|go)) (?:the |to the )?(?:web|internet|online)\b/g;
const wantsStandard = (words: string) => {
  const q = words.replace(offline, " ");
  return masterMemory.test(q) || (!fromTheWeb.test(q) && !quoted.test(q) && ownStandard.some((r) => r.test(q)));
};
const noMemory = /\b(?:without|don't|do not|never|no|ignore|skip|exclude|avoid|leave out|disable) (?:(?:use|using|access|consult|consulting|apply|include|including|check|checking|refer to|reference|pull|rely on|relying on|look at|read|search) )?(?:(?:the|my|our|any|private|saved|loaded|master|internal|proposal|service|pricing|company) ){0,5}(?:memory|standards?|rules?|guidelines?|playbook|requirements?)\b|\bmemory (?:off|disabled)\b/;
// The same no in other words. "I don't know what our standard says" is a question about it.
const keepOut = /\b(?:don't|do not|never|stop|without|instead of|rather than|not from|turn off|switch off) (?!(?:know|remember|recall|understand|see|think|have|forget|want to (?:break|miss|violate))\b)(?:\S+ )?(?:(?!\b(?:just|but|only|use|check)\b)[^.?!;,]){0,40}\b(?:memory|standards?|guidelines?|playbook)\b|\b(?:leave|keep) [^.?!;]{0,30}\b(?:memory|standards?|guidelines?|playbook) (?:out|aside)\b|\bmemory (?:is|was)(?: not|n't) (?:needed|necessary|required|relevant)\b/;
// "There is no standard in this answer" and "don't ignore our standard" are no refusals.
const noRefusal = /\b(?:there is|there's|is there|are there|i have|we have|it has|has|have) no\b|\b(?:don't|do not|never) (?:ignore|forget|skip|leave out)\b/g;
const refuses = (words: string) => {
  const q = words.replace(offline, " ").replace(noRefusal, " ");
  return noMemory.test(q) || keepOut.test(q);
};
const newTopic = /^(?:new (?:topic|question|customer)|unrelated|switch topics?|start over|separately)\b/;
const related = /\b(that|those|them|it|the same|the above|your last|the previous|the second|the first)\b|^(?:and |what (?:if|about)|how about|why|which one|which kind|continue|yes|no|go on|say more|try again|shorter|more detail|can you elaborate)\b/;
// After a private answer the next words build on it, unless they clearly ask about something else: a pest, an agency, a product
// or news, as a question of its own. Without the private answer the AI would get one sentence and none of the facts in it.
const lookups = /\b(?:search|research|web|online|internet|look up|google|news|latest)\b|\.com\b/;
const publicMatter = /\b(?:epa|fda|cdc|usda|osha|aib|sqf|brc(?:gs)?|haccp|health department|regulations?|(?:state|federal|local) (?:laws?|rules?)|pesticides?|insecticides?|rodenticides?|products?|competitors?|who (?:owns|runs|manages))\b/;
const asks = /^(?:(?:and|also|so|ok|okay|now|then|but|hey|yes|yeah|no|thanks|thank you|great|good|perfect|continue|quick question)[ ,:.!]*)*(?:what(?:'s| is| are)?|why|how|which|when|where|who|do|does|did|is|are|can|could|should|will|would|tell me about|explain)\b/;
const pointsBack = /\b(?:that|this|those|these|them|your|our|my|above|(?:it|they) (?:appl|cover|say|said|includ|mean|allow|mention|requir|count)\w*|the (?:standards?|rules?|sections?|scope|draft|wording|email|answer|reply|same|previous|first|second|third)|the (?:last|other|next|new|final|revised|whole) (?:version|draft|scope|one|parts?|points?|paragraph|sentence|section|bullet|line|email))\b/;
const shortTurn = /^(?:and|what about|how about)(?: \S+){1,3}$/;
const standsAlone = (q: string) =>
  lookups.test(q) || ((intent.entomologist.test(q) || publicMatter.test(q)) && asks.test(q) && !pointsBack.test(q) && !shortTurn.test(q.replace(/\W+$/, "")));

export function planQuestion(text: string, turns: readonly Prior[] = [], photo = false): Specialist[] {
  const q = text.toLowerCase().replace(/[’‘]/g, "'").replace(/[-_\s]+/g, " ").trim();
  if (!q && !photo) return [];
  const last = turns.at(-1);
  const prior = last?.role === "assistant" && !newTopic.test(q) ? turns.at(-2) : undefined;
  const inherited = prior?.skills ?? (prior?.specialist && prior.specialist !== "auto" ? [prior.specialist] : []);
  const use = new Set<Specialist>();
  for (const key of SPECIALISTS) {
    if (key !== "memory" && intent[key].test(q)) use.add(key);
  }
  if (photo) use.add("entomologist");
  if (prior && related.test(q)) {
    for (const key of inherited) if (key !== "memory" && key !== "trainer") use.add(key);
  }
  // A buyer simulation continues through an ordinary spoken reply, which may well name a pest or the service plan. An order to do something else ends it.
  const changingTask = photo || wantsStandard(q)
    || /^(?:(?:ok|okay|now|then|please|great|good|thanks|can you|could you)[ ,.!]*)*(?:stop|end|exit|finish|switch|write|draft|create|prepare|identify|look up|research|search)\b/.test(q);
  if (inherited.includes("trainer") && !changingTask) use.add("trainer");
  if (/\b(?:stop|end|exit|finish) (?:the |this )?(?:role ?play|practice|coaching|simulation)\b/.test(q)) use.delete("trainer");
  // A photo without words, or with "What is this?", is a question of its own.
  const follow = usesMemory(prior) && !standsAlone(q) && (!photo || /\b(?:scope|draft|wording|email|section|standards?|rules?|your|that)\b/.test(q));
  if (!refuses(q) && (wantsStandard(q) || follow)) use.add("memory");
  return SPECIALISTS.filter((skill) => use.has(skill));
}
