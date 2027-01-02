import { expect, it } from "vitest";
import { planQuestion, type Specialist } from "@/lib/intel/specialists";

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
  ], "memory", false)).toEqual([]));

it("builds on a private answer, because without it the AI would get one sentence and no facts", () =>
  expect(wrong([
    "Write the customer email.", "Now write the customer email.", "Turn your suggestions into an email.", "Explain the second point.", "Show me the revised scope.", "Fix the wording then.", "Ok, do that.", "Add the dock doors.",
    "Is anything else missing?", "Are you sure?", "Rewrite the scope with your changes.", "Coach me on presenting this.", "Does it apply to mice too?", "What about ants?", "Why?", "No, weekly instead.", "make it sound less formal",
    "the customer wants it in spanish", "thanks, now the email", "which of those matter most for rodents", "And for the dock doors?",
  ], "memory", true, reviewed)).toEqual([]));

it("goes back to open research when the next question stands on its own", () => {
  expect(wrong([
    "Why do ants swarm in spring?", "What if a customer finds mice in the walls?", "How long do German cockroaches live?", "What are the EPA rules for bait near schools?", "And what about ants in Ohio?", "Search for the latest news about ants.",
    "search for spotted lanternfly news in Michigan", "Look up Meridian Works in Dayton", "Is the brown recluse found in Detroit?", "What's the latest on bed bugs in hotels?", "New topic. Help me with a price objection.",
    "Without our standard, rewrite it.", "Which insecticides are banned in schools?", "How do I tell a rat from a mouse?",
  ], "memory", false, reviewed)).toEqual([]);
  expect(planQuestion("What is in this photo, and what should I check on site?", reviewed, true)).toEqual(["entomologist"]);
  expect(planQuestion("Add this to the scope.", reviewed, true)).toContain("memory");
});

it("goes on with the exercise while the rep answers as in real life, and ends it on an order", () => {
  expect(wrong([
    "We check every dock door for mice twice a month, so you pay for fewer surprises.", "Our service plan covers weekly visits and a written report.", "Let me write down what you need first.", "What does a rodent sighting cost you during an audit?",
    "I can send you our research on that.", "We finish each visit with a walk-through.", "Would it help if I walked the docks with you instead of talking price?", "I'd identify the entry points first, then seal them.",
  ], "trainer", true, practicing)).toEqual([]);
  expect(wrong(["Stop the role play.", "Ok, write the customer email.", "Now draft a scope for weekly service.", "Search for news about rodents in Detroit.", "New topic. What ant is this?", "end the exercise please"], "trainer", false, practicing)).toEqual([]);
});
