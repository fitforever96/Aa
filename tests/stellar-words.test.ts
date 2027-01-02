import { expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { planQuestion, type Specialist } from "@/lib/intel/specialists";
import { toSend } from "@/lib/intel/talks";

/** What a rep really types or dictates. Each list has one right reading, and the line under the box says the same before sending. */
const after = (skills: Specialist[]) => [{ role: "user" as const, specialist: "auto" as const, skills }, { role: "assistant" as const, specialist: "auto" as const, skills }];
const reviewed = after(["scope", "memory"]), practicing = after(["sales", "trainer"]);
const wrong = (list: string[], key: Specialist, want: boolean, turns: ReturnType<typeof after> = []) => list.filter((q) => planQuestion(q, turns).includes(key) !== want);

it("consults the private standard when the rep asks for it", () =>
  expect(wrong([
    "Use our Master Memory to review this scope.", "what does our master memory say about drains", "pull up master memory and tell me how we word guarantees", "what's our rule on device counts",
    "does this match our standards", "check my standard for rodent wording", "run this past our internal guidelines", "per our playbook how should I open", "check it with the playbook",
    "What does the standard say about guarantees?", "I don't know what our standard says about guarantees", "I don't remember our rules for apartments", "can you double check this against our proposal standard",
    "use memory", "apply our usual proposal standard here", "is this okay under our pricing rules", "According to our rules, can I promise a result?",
    "check the master memery for the frequency rule", "mastermemory what do we do for hotels", "check my saved memory for how we do bakeries", "what's in my memory about exclusions", "what do i have saved in memory about response times",
    "check the private standard", "check this scope against the standards", "what's our policy on guarantees", "what does my standard document say about price", "what's the rule in my standard on naming programs", "our company standards for restaurants",
    "don't search the web just use master memory", "don't use the web, use my standard", "no web just check our standards", "There is no proposal standard in this answer. Check Master Memory", "is there no master memory rule for that?",
  ], "memory", true)).toEqual([]));

it("leaves it out whenever the rep says so, in whatever words", () =>
  expect(wrong([
    "Draft a scope without using Master Memory.", "Don't use Master Memory for this one.", "Draft a scope but leave out our standards.", "Draft a scope, no Master Memory please.", "Please don't send our proposal standard. Draft a scope.",
    "Leave Master Memory out of this. Draft a scope.", "Keep Master Memory out of it. What fly is this?", "I don't want Master Memory used here.", "Master Memory is not needed.", "Draft a scope without touching our Master Memory.",
    "Don't share our standard with the AI.", "Turn off Master Memory and draft a scope.", "Stop using Master Memory. What ant is this?", "Not from our standard: what ant is this?", "Instead of our standard, use the web: what is new about ants?",
    "Without our company's standards, draft a scope.", "Don’t use Master Memory.",
  ], "memory", false)).toEqual([]));

it("keeps ordinary questions public, also about other people's rules", () =>
  expect(wrong([
    "what are FDA guidelines for flies in food plants", "What are the company rules at Walmart warehouses for contractors?", "what's the standard treatment for bed bugs", "is there an industry standard for termite monitoring",
    "what does the AIB standard say about exterior bait stations", "their company guidelines want monthly trend reports, what should I ask", "the customer's internal rules ban glue boards, what else can we use",
    "How do I use memory hooks in a sales pitch?", "what do you remember about mosquitoes", "how do health inspectors rule on fruit flies", "give me a memorable opening line", "what should be in a scope for a bakery",
    "Orkin standards", "What are Orkin standards for bed bug service?", "look up orkin's guidelines on orkin.com for bed bug prep", "Company rules at the plant say no spraying during production. What can we do for flies?", "customer said our internal rules don't allow bait stations outside",
    "her email says 'our standard is twice a month' what do i say", "Is there a proposal standard for GSA contracts?", "the RFP says: follow our proposal requirements. what does that mean for pest control", "what are my rules of thumb for german roach counts", "check my memory: do carpenter ants eat wood?",
    "my standard answer is we come monthly, how do i say it better", "our standard service is monthly. is that enough for german roaches in a restaurant?", "what are our guidelines from EPA on neonics", "How often should we check memory care rooms for bed bugs?", "use memory foam encasement",
    "facility manager asked if our standards are aligned with AIB", "school district says use our guidelines for IPM, its a PDF, what should i watch for", "my rule is two inches off the wall for traps, is that right", "are orkin rules different for canine inspections",
  ], "memory", false)).toEqual([]));

it("builds on a private answer, because without it the AI would get one sentence and no facts", () =>
  expect(wrong([
    "Write the customer email.", "Now write the customer email.", "Turn your suggestions into an email.", "Explain the second point.", "Show me the revised scope.", "Fix the wording then.", "Ok, do that.", "Add the dock doors.",
    "Is anything else missing?", "Are you sure?", "Rewrite the scope with your changes.", "Coach me on presenting this.", "Does it apply to mice too?", "What about ants?", "Why?", "No, weekly instead.", "make it sound less formal",
    "the customer wants it in spanish", "thanks, now the email", "which of those matter most for rodents", "And for the dock doors?",
    "Add flies and make the frequency twice monthly", "change 20 to 24", "swap the second and third bullets", "ok but they want it every other week", "the last bullet is wrong, they have 12 stations not 20", "translate to spanish", "what did you leave out", "sounds stiff", "add a sentence on rodents",
  ], "memory", true, reviewed)).toEqual([]));

it("goes back to open research when the next question stands on its own", () => {
  expect(wrong([
    "Why do ants swarm in spring?", "What if a customer finds mice in the walls?", "How long do German cockroaches live?", "What are the EPA rules for bait near schools?", "And what about ants in Ohio?", "Search for the latest news about ants.",
    "search for spotted lanternfly news in Michigan", "Look up Meridian Works in Dayton", "Is the brown recluse found in Detroit?", "What's the latest on bed bugs in hotels?", "New topic. Help me with a price objection.",
    "Without our standard, rewrite it.", "Which insecticides are banned in schools?", "How do I tell a rat from a mouse?",
    "Why are german roaches so hard to get rid of?", "what about the new EPA rule on rodenticides", "Yes. Also, what pests does a bakery usually get?", "Continue. Who owns the Marriott downtown?", "how about cluster flies, when do they come in", "what are carpenter bees attracted to",
  ], "memory", false, reviewed)).toEqual([]);
  expect(planQuestion("What is in this photo, and what should I check on site?", reviewed, true)).toEqual(["entomologist"]);
  expect(planQuestion("Add this to the scope.", reviewed, true)).toContain("memory");
});

it("goes on with the exercise while the rep answers as in real life, and ends it on an order", () => {
  expect(wrong([
    "We check every dock door for mice twice a month, so you pay for fewer surprises.", "Our service plan covers weekly visits and a written report.", "Let me write down what you need first.", "What does a rodent sighting cost you during an audit?",
    "I can send you our research on that.", "We finish each visit with a walk-through.", "Would it help if I walked the docks with you instead of talking price?", "I'd identify the entry points first, then seal them.",
    "Our standards mean every station gets checked every month.", "I hear you. Our service standards are higher than theirs, and that is what the price covers.", "Well our rules are we never skip a station", "I'd ask what their current guy does about the dock",
  ], "trainer", true, practicing)).toEqual([]);
  expect(wrong(["Stop the role play.", "Ok, write the customer email.", "Now draft a scope for weekly service.", "Search for news about rodents in Detroit.", "New topic. What ant is this?", "end the exercise please"], "trainer", false, practicing)).toEqual([]);
});

it("goes on after an answer that came without words", async () => {
  const turns = [["user", "What ant is this?"], ["assistant", " "], ["user", "Are you there?"]].map(([role, text], i) => ({ id: `say_${i}`, role: role as "user" | "assistant", text, at: "2027-01-02T00:00:00.000Z" }));
  expect((await toSend(turns)).map((t) => t.text)).toEqual(["What ant is this?", "Are you there?"]);
});

it("never reaches Residential", () => {
  const seen = new Set<string>();
  const find = (from: string, name: string) => {
    const at = name.startsWith("@/") ? join("src", name.slice(2)) : name.startsWith(".") ? join(dirname(from), name) : "";
    return at && ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => at + end).find((f) => /\.tsx?$/.test(f) && existsSync(f));
  };
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, "utf8").replace(/^(?:import|export) type [^;]*;/gm, "");
    // What a page loads by itself. The tasks for the AI are fetched later, each by the screen that needs it.
    for (const m of code.matchAll(/\b(?:from|import)\s*"([^"]+)"/g)) {
      const next = find(file, m[1]);
      if (next) walk(next);
    }
  };
  ["src/app/layout.tsx", "src/app/residential/page.tsx"].forEach(walk);
  expect(seen.size).toBeGreaterThan(40);
  expect([...seen].filter((f) => /stellar|specialists|intel\/talks/i.test(f))).toEqual([]);
});
