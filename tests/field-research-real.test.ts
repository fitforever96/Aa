import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureSeeded, setDB, StudioDB } from "@/lib/db";
import type { BriefDraft } from "@/lib/field/evidence";
import { siteBrief } from "@/lib/field/research";
import { answers, using, type Finding } from "./field-research";

/**
 * The first real run looked up a public convention center, and the rules of that day threw away its phone
 * number, its general manager and its size, although both AIs had found them. These are its public pages as they
 * are written, in the form each service delivers them. The person is made up. The rest is public business data.
 */
beforeEach(async () => {
  const d = new StudioDB(`field-real-${Math.random()}`);
  setDB(d);
  await ensureSeeded(d);
});
afterEach(() => vi.unstubAllGlobals());

const ADDRESS = "400 North High Street, Columbus, OH 43215";
const NAME = "Greater Columbus Convention Center";
const SITE = "https://columbusconventions.com";
const CONTACT = `${SITE}/contact/`;
const ABOUT = `${SITE}/about/`;
const APPOINTED = `${SITE}/appoint-jordan-sample-as-new-general-manager/`;
const BUREAU = "https://www.experiencecolumbus.com/listing/greater-columbus-convention-center/5617/";
const GUIDE = "https://tradeshowtips.com/convention-centers/greater-columbus-convention-center/";

const draft = (over: Partial<BriefDraft>): BriefDraft => ({ name: NAME, others: [], identityRefs: [1], fields: [{ key: "operations", status: "documented", text: "A convention center.", refs: [1] }], strategy: [], contacts: [], decisionMakers: [], areas: [], suggestedRoles: ["Facilities manager"], ...over });

/** OpenAI quotes a page it opened. The name of the center stands only in the page's title. */
const OPENAI: { findings: Finding[]; draft: BriefDraft } = {
  findings: [
    { url: CONTACT, title: `Contact - ${NAME}`, said: `${NAME} is at 400 North High Street, Columbus, Ohio 43215.`, words: "400 North High Street Columbus, Ohio 43215 (614) 827-2500" },
    { url: CONTACT, title: `Contact - ${NAME}`, said: `The office phone of the ${NAME} is 614.827.2500.`, words: `For questions relating to the ${NAME}, you may call us at 614.827.2500.` },
    { url: ABOUT, title: `About - ${NAME}`, said: `The ${NAME} covers 1.8 million square feet.`, words: "1.8 million square feet" },
    { url: ABOUT, title: `About - ${NAME}`, said: "It has 447,000 square feet of exhibit space, 373,000 of them contiguous.", words: "373,000 square feet of contiguous exhibit space and 447,000 square feet overall" },
    { url: `${SITE}/world-class-operations/`, title: `# WORLD-CLASS OPERATIONS FOR 2026 - ${NAME}`, said: `Jordan Sample is general manager of the ${NAME}.`, words: `said Jordan Sample, general manager of the ${NAME} for Legends Global, which manages the venue.` },
  ],
  draft: draft({
    contacts: [{ kind: "phone", scope: "site", value: "614.827.2500", refs: [2] }],
    decisionMakers: [{ name: "Jordan Sample", role: `General Manager, ${NAME}`, scope: "site", refs: [5] }],
    areas: [{ sqft: 1_800_000, kind: "building", refs: [3] }, { sqft: 447_000, kind: "building", refs: [4] }, { sqft: 373_000, kind: "tenant", refs: [4] }],
  }),
};
/** Claude's service cuts every excerpt after 150 characters. The manager stands only in the title of the announcement. */
const CLAUDE: { findings: Finding[]; draft: BriefDraft } = {
  findings: [
    { url: CONTACT, title: `Contact - ${NAME}`, said: `${NAME} has its mailing address at 400 North High Street, Columbus, OH 43215.`, words: `Mailing Address: ${NAME} 400 North High Street Columbus, OH 43215 We look forward to serving you. 400 North High Street Colum...` },
    { url: CONTACT, title: `Contact - ${NAME}`, said: "The center's phone is 614.827.2500.", words: `For questions relating to the ${NAME}, you may call us at 614.827.2500. If you have an inquiry regarding an item that you ha...` },
    { url: BUREAU, title: NAME, said: `The visitors bureau lists the ${NAME}, phone (614) 221-6623.`, words: "Greater Columbus Convention & Visitors Bureau 629 N. High St., Suite 400 Columbus, OH 43215 (614) 221-6623 800-354-2657" },
    { url: APPOINTED, title: `${NAME} and Legends Global Appoint Jordan Sample as New General Manager - ${NAME}`, said: `Jordan Sample was appointed general manager of the ${NAME}.`, words: `COLUMBUS, Ohio - The ${NAME} (GCCC) and Legends Global, the premium live events company, announced today the appointment...` },
    { url: ABOUT, title: `About - ${NAME}`, said: "The convention center is about 1.8 million sq. ft.", words: "1.8 million square feet 373,000 square feet of contiguous exhibit space and 447,000 square feet overall 114,000 square feet of ballroom space, includi..." },
    { url: GUIDE, title: `${NAME}: Exhibitor Guide`, said: "Fern Exposition Services has an office in the building.", words: "Fern Exposition Services is the venue's preferred general service contractor and has an office in the building." },
  ],
  draft: draft({
    others: ["Fern Exposition Services", "Invented Tours"],
    contacts: [{ kind: "phone", scope: "site", value: "(614) 221-6623", refs: [3] }, { kind: "phone", scope: "site", value: "614-827-2500", refs: [2] }],
    decisionMakers: [{ name: "Jordan Sample", role: "General Manager", scope: "organization", refs: [4] }],
    areas: [{ sqft: 1_800_000, kind: "building", refs: [5] }, { sqft: 114_000, kind: "building", refs: [5] }],
  }),
};

describe("A real convention center", () => {
  for (const [ai, real] of [["openai", OPENAI], ["claude", CLAUDE]] as const)
    it(`${ai}: phone, website, general manager and size are confirmed, each by the center's own page`, async () => {
      answers(ai, { findings: real.findings }, { sort: real.draft });
      const { site, warnings } = await siteBrief({ address: ADDRESS }, { settings: using(ai) });
      expect(site.name).toBe(NAME);
      expect(site.contacts).toEqual([
        { kind: "phone", value: "(614) 827-2500", label: "Business phone", scope: "site", sources: [expect.objectContaining({ url: CONTACT })] },
        { kind: "website", value: CONTACT, label: "Official website", scope: "site", sources: [expect.objectContaining({ url: CONTACT })] },
      ]);
      expect(site.decisionMakers).toEqual([{ name: "Jordan Sample", role: "General Manager", scope: "organization", sources: [expect.objectContaining({ url: ai === "openai" ? `${SITE}/world-class-operations/` : APPOINTED })] }]);
      // One hall, a ballroom or all exhibit space is no size of the building.
      expect(site.areas).toEqual([{ sqft: 1_800_000, kind: "building", sources: [expect.objectContaining({ url: ABOUT })] }]);
      expect(site.toCheck).toEqual([]);
      const said = JSON.stringify(site) + warnings.join(" ");
      expect(said).not.toMatch(/221-6623|"title":"#/);
      expect(said).not.toMatch(/a business phone|a named contact|a floor area/);
      if (ai === "claude") expect(warnings.join(" ")).toMatch(/Also at this address: Fern Exposition Services\. Make sure whom you mean/);
    });

  it("claude without the business's name: nothing counts as confirmed, and nothing is lost without a word", async () => {
    answers("claude", { findings: CLAUDE.findings }, { sort: { ...CLAUDE.draft, name: "" } });
    const { site } = await siteBrief({ address: ADDRESS }, { settings: using("claude") });
    expect([site.name, site.contacts, site.decisionMakers, site.areas]).toEqual(["Commercial site", [], [], []]);
    expect(site.toCheck.map((x) => [x.what, x.text, x.source.url])).toEqual([
      ["phone", "A phone number was found on experiencecolumbus.com and isn’t confirmed in its text. Check the page.", BUREAU],
      ["phone", "(614) 827-2500 stands on columbusconventions.com, and it isn’t clear which business here it belongs to. Check the page.", CONTACT],
      ["person", "A name for the job “General Manager” was found on columbusconventions.com and isn’t confirmed in its text. Check the page.", APPOINTED],
      ["size", "A size was found on columbusconventions.com and isn’t confirmed in its text. Check the page.", ABOUT],
    ]);
  });

  it("the page of somebody else gives something to check, never a confirmed contact", async () => {
    const words = `${NAME}, 400 North High Street, Columbus, OH 43215. Phone (614) 827-2500. The facility is approximately 1.8 million sq. ft. Jordan Sample, General Manager.`;
    for (const ai of ["claude", "openai"] as const) {
      answers(ai, { findings: [{ url: GUIDE, title: `${NAME}: Exhibitor Guide`, said: "A guide for exhibitors.", words: words.slice(0, 100) }, { url: GUIDE, title: `${NAME}: Exhibitor Guide`, said: "Size and manager.", words: words.slice(100) }] }, { sort: draft({ contacts: [{ kind: "phone", scope: "site", value: "6148272500", refs: [1] }], decisionMakers: [{ name: "Jordan Sample", role: "General Manager", scope: "site", refs: [2] }], areas: [{ sqft: 1_800_000, kind: "building", refs: [2] }] }) });
      const { site } = await siteBrief({ address: ADDRESS }, { settings: using(ai) });
      expect([site.contacts, site.decisionMakers, site.areas]).toEqual([[], [], []]);
      expect(site.toCheck.map((x) => x.text)).toEqual([
        "(614) 827-2500 stands on tradeshowtips.com, which doesn’t look like the business’s own website. Check the page.",
        "Jordan Sample, General Manager, is named on tradeshowtips.com, which doesn’t look like the business’s own website. Check the page.",
        "About 1,800,000 sq ft stands on tradeshowtips.com. Check the page.",
      ]);
      expect(site.toCheck.map((x) => x.value)).toEqual(["(614) 827-2500", "Jordan Sample, General Manager", "1,800,000 sq ft"]);
    }
  });

  it("a number that only the AI wrote is never shown, and a private one isn't even mentioned", async () => {
    const contact = (words: string, value = "(614) 555-0177"): [{ findings: Finding[] }, { sort: BriefDraft }] => [{ findings: [{ url: CONTACT, title: `Contact - ${NAME}`, said: `Call ${value}.`, words }] }, { sort: draft({ contacts: [{ kind: "phone", scope: "site", value, refs: [1] }] }) }];
    for (const ai of ["claude", "openai"] as const) {
      answers(ai, ...contact("400 North High Street Columbus, Ohio 43215. We look forward to serving you."));
      const invented = await siteBrief({ address: ADDRESS }, { settings: using(ai) });
      expect(invented.site.contacts.map((c) => c.kind)).toEqual(["website"]);
      expect(invented.site.toCheck).toEqual([{ what: "phone", text: "A phone number was found on columbusconventions.com and isn’t confirmed in its text. Check the page.", source: expect.objectContaining({ url: CONTACT }) }]);
      expect(JSON.stringify(invented)).not.toMatch(/555-0177/);
      for (const words of ["400 North High Street Columbus, Ohio 43215. Mobile (614) 555-0177", "400 North High Street Columbus, Ohio 43215. Fax: (614) 555-0177", "400 North High Street Columbus, Ohio 43215. (614) 555-0177 (cell)"]) {
        answers(ai, ...contact(words));
        const { site, warnings } = await siteBrief({ address: ADDRESS }, { settings: using(ai) });
        expect([site.contacts.map((c) => c.kind), site.toCheck, warnings.filter((w) => /left out: private/.test(w)).length]).toEqual([["website"], [], 1]);
        expect(JSON.stringify(site)).not.toMatch(/555-0177/);
      }
    }
  });

  it("somebody who had the job before, and a name beside another job, are nobody to ask for", async () => {
    const people = (words: string, role = "General Manager"): [{ findings: Finding[] }, { sort: BriefDraft }] => [{ findings: [OPENAI.findings[0], { url: ABOUT, title: `About - ${NAME}`, said: "The team.", words }] }, { sort: draft({ decisionMakers: [{ name: "Jordan Sample", role, scope: "organization", refs: [2] }] }) }];
    for (const ai of ["claude", "openai"] as const) {
      for (const words of ["Jordan Sample, former general manager, retired in May.", "The center thanks its former General Manager Jordan Sample.", "Jordan Sample Director of Sales Robin Example General Manager"]) {
        answers(ai, ...people(words));
        const { site } = await siteBrief({ address: ADDRESS }, { settings: using(ai) });
        expect(site.decisionMakers, words).toEqual([]);
        expect(JSON.stringify(site.toCheck), words).not.toMatch(/Jordan Sample/);
      }
      answers(ai, ...people("Our General Manager Jordan Sample and Director of Operations Robin Example"));
      expect((await siteBrief({ address: ADDRESS }, { settings: using(ai) })).site.decisionMakers).toMatchObject([{ name: "Jordan Sample", role: "General Manager" }]);
    }
  });

  it("a chain's page about another plant is no size of this one", async () => {
    const page = (words: string): Finding => ({ url: "https://birchhallfoods.example.com/about", title: "About Birch Hall Foods", said: words, words });
    const home: Finding = { url: "https://birchhallfoods.example.com/toledo", title: "Birch Hall Foods Toledo", said: "Birch Hall Foods, 1200 Birch Hall Road, Toledo, OH 43604.", words: "Birch Hall Foods, 1200 Birch Hall Road, Toledo, OH 43604." };
    const areas = async (words: string) => {
      answers("claude", { findings: [home, page(words)] }, { sort: draft({ name: "Birch Hall Foods", areas: [{ sqft: 84_000, kind: "building", refs: [2] }] }) });
      const { site } = await siteBrief({ address: "1200 Birch Hall Road, Toledo, OH 43604" }, { settings: using("claude") });
      return [site.areas.length, site.toCheck.map((x) => x.text)];
    };
    expect(await areas("Our Dayton plant has 84,000 square feet.")).toEqual([0, ["84,000 sq ft stands on birchhallfoods.example.com, not clearly for this address. Check the page."]]);
    expect(await areas("Our plant in Toledo has 84,000 square feet.")).toEqual([1, []]);
    // The address stands on another page of the same website, and this one speaks of no other place.
    expect(await areas("The building has 84,000 square feet.")).toEqual([1, []]);
    expect(await areas("The building in Dayton has 84,000 square feet.")).toEqual([0, ["84,000 sq ft stands on birchhallfoods.example.com, not clearly for this address. Check the page."]]);
    expect(await areas("The plant at 9 Other Street, Dayton, OH has 84,000 square feet.")).toEqual([0, []]);
  });

  describe("the same rule at other places, all made up", () => {
    const ask = async (ai: "claude" | "openai", name: string, address: string, pages: [url: string, title: string, words: string][], over: Partial<BriefDraft>) => {
      answers(ai, { findings: pages.map(([url, title, words]) => ({ url, title, said: `${name}: ${words}`, words })) }, { sort: draft({ name, ...over }) });
      const { site } = await siteBrief({ address }, { settings: using(ai) });
      return { contacts: site.contacts.map((c) => `${c.kind} ${c.scope} ${c.kind === "website" ? c.value.split("/")[2] : c.value}`), people: site.decisionMakers.map((p) => `${p.name}, ${p.role}`), areas: site.areas.map((a) => `${a.sqft} ${a.kind}`), check: site.toCheck.map((x) => x.value ?? x.what) };
    };
    const phone = (value: string, ref: number) => ({ contacts: [{ kind: "phone" as const, scope: "site" as const, value, refs: [ref] }] });
    const person = (name: string, role: string, ref: number) => ({ decisionMakers: [{ name, role, scope: "organization" as const, refs: [ref] }] });
    const cases: [string, Parameters<typeof ask> extends [unknown, ...infer R] ? R : never, Awaited<ReturnType<typeof ask>>][] = [
      ["a school district under its initials", ["Toledo Birch Schools", "20 Maple Row, Toledo, OH 43604", [["https://www.tbs.example.org/contact", "Contact Us | Toledo Birch Schools", "20 Maple Row, Toledo, OH 43604 | 419-555-0123"], ["https://www.tbs.example.org/operations", "Operations | Toledo Birch Schools", "Dana Sample, Director of Facilities"]], { ...phone("4195550123", 1), ...person("Dana Sample", "Director of Facilities", 2) }], { contacts: ["phone site (419) 555-0123", "website site www.tbs.example.org"], people: ["Dana Sample, Director of Facilities"], areas: [], check: [] }],
      ["a nursing home, with letters behind the name", ["Juniper Bend Nursing & Rehabilitation", "7 Juniper Lane, Ember, MI 48000", [["https://juniperbend.example.com/", "Juniper Bend Nursing & Rehabilitation", "7 Juniper Lane, Ember, MI 48000. Phone: 313.555.0190"], ["https://juniperbend.example.com/team", "Our team", "Robin Example, MSN, RN, LNHA, Administrator"]], { ...phone("313-555-0190", 1), ...person("Robin Example", "Administrator", 2) }], { contacts: ["phone site (313) 555-0190", "website site juniperbend.example.com"], people: ["Robin Example, Administrator"], areas: [], check: [] }],
      ["a hotel on the page of its chain", ["Maple Row Inn Toledo", "88 Lake Road, Toledo, OH 43604", [["https://www.bigchain.example.com/hotels/toledo", "Maple Row Inn Toledo", "Maple Row Inn Toledo, 88 Lake Road, Toledo, OH 43604. Front desk 419-555-0166"]], phone("419-555-0166", 1)], { contacts: [], people: [], areas: [], check: ["(419) 555-0166"] }],
      ["a business in an agency's record", ["Birch Street Diner", "14 Birch Street, Toledo, OH", [["https://health.example.gov/r/1", "Inspection report", "Birch Street Diner, 14 Birch Street, Toledo, OH. Phone 419-555-0188."]], phone("419-555-0188", 1)], { contacts: ["phone site (419) 555-0188"], people: [], areas: [], check: [] }],
      ["the agency's own number on that record", ["Birch Street Diner", "14 Birch Street, Toledo, OH", [["https://health.example.gov/r/1", "Inspection report", "Birch Street Diner, 14 Birch Street, Toledo, OH."], ["https://health.example.gov/r/1", "Inspection report", "County health office, 5 Court Street, Toledo, OH. Phone 419-555-0100."]], phone("419-555-0100", 2)], { contacts: [], people: [], areas: [], check: [] }],
      ["an office building with its size", ["Harbor Point Tower", "1 Harbor Point Drive, Toledo, OH", [["https://harborpointtower.example.com/", "Harbor Point Tower", "Harbor Point Tower, 1 Harbor Point Drive, Toledo, OH, is a 320,000-square-foot office building."]], { areas: [{ sqft: 320_000, kind: "building", refs: [1] }] }], { contacts: ["website site harborpointtower.example.com"], people: [], areas: ["320000 building"], check: [] }],
      ["somebody else's job in front of a name", ["Birch Hall Foods", "1200 Birch Hall Road, Toledo, OH", [["https://birchhallfoods.example.com/", "Birch Hall Foods", "Birch Hall Foods, 1200 Birch Hall Road, Toledo, OH."], ["https://birchhallfoods.example.com/team", "Team", "Jamie Placeholder Plant Manager Birch Hall Foods Dana Sample Director of Sales"]], person("Dana Sample", "Plant Manager", 2)], { contacts: ["website site birchhallfoods.example.com"], people: [], areas: [], check: ["person"] }],
    ];
    for (const [what, args, want] of cases)
      it(what, async () => {
        for (const ai of ["claude", "openai"] as const) expect(await ask(ai, ...args), ai).toEqual(want);
      });
  });

  describe("the words of a page, as websites really write them", () => {
    const NAME = "Birch Hall Foods", A = "1200 Birch Hall Road, Toledo, OH 43604", H = "https://birchhallfoods.example.com";
    type Page = [url: string, title: string, words: string];
    const HOME: Page = [`${H}/`, NAME, `${NAME}, ${A}`];
    /** What is confirmed, what is to be checked, or "nothing". */
    const read = async (pages: Page[], over: Partial<BriefDraft>, { name = NAME, address = A } = {}) => {
      answers("claude", { findings: pages.map(([url, title, words]) => ({ url, title, said: words, words })) }, { sort: draft({ name, fields: [], suggestedRoles: [], ...over }) });
      const { site } = await siteBrief({ address }, { settings: using("claude") });
      return [...site.contacts.filter((c) => c.kind !== "website").map((c) => `${c.scope} ${c.value}`), ...site.decisionMakers.map((p) => `${p.name}, ${p.role}`), ...site.areas.map((a) => `${a.sqft} ${a.kind}`), ...site.toCheck.map((x) => `check: ${x.text}`)].join(" | ") || "nothing";
    };
    const phone = (ref = 1, scope: "site" | "organization" = "site"): Partial<BriefDraft> => ({ contacts: [{ kind: "phone", scope, value: "(419) 555-0100", refs: [ref] }] });

    it("the business has one name, with or without The, Inc. and &", async () => {
      for (const [name, title] of [["The Birch Hall Foods", NAME], ["Birch Hall Foods, Inc.", NAME], ["Birch Hall Foods LLC", NAME], ["Birch Hall Foods – Toledo plant", NAME], ["Birch Hall Foods & Kitchens", "Birch Hall Foods and Kitchens"], ["Birch Hall Foods and Kitchens", "Birch Hall Foods & Kitchens"], ["Birch Hall’s Foods", "Birch Hall's Foods"]])
        expect(await read([[`${H}/contact`, `Contact - ${title}`, `${A} (419) 555-0100`]], phone(), { name }), name).toBe("site (419) 555-0100");
      // What is left of a name has to be more than the city or "Center".
      expect(await read([["https://toledocenter.example.com/", "Toledo", `${A} (419) 555-0100`]], phone(), { name: "Toledo, Inc." })).toBe("check: (419) 555-0100 stands on toledocenter.example.com, but the page doesn’t name the business. Check the page.");
    });

    it("a phone counts in every usual spelling and line", async () => {
      for (const words of [`${A} Phone: (419) 555-0100 Fax: (419) 555-0199`, `${A} P (419) 555-0100 F (419) 555-0199`, `Home | Contact | (419) 555-0100 | ${A}`, `${A} Call or text (419) 555-0100`, `${A} 419–555–0100`, `${A} 419/555-0100`, `${A} T: +1 419 555 0100 ext. 2`, `(419) 555-0199 fax (419) 555-0100 phone ${A}`, `Suite F, ${A}, Building C: (419) 555-0100`, `© 2026 BHF ${A} (419) 555-0100`, `Plan Your Event ${A} (419) 555-0100`, `Our Campus: ${A} (419) 555-0100`, `00 Birch Hall Road, Toledo, OH 43604. ${A} (419) 555-0100`, "1200 Birch Hall Rd., Toledo 43604 (419) 555-0100", `Mail: P.O. Box 12, Toledo, OH 43697. Plant: ${A}. (419) 555-0100`])
        expect(await read([[`${H}/contact`, `Contact - ${NAME}`, words]], phone()), words).toBe("site (419) 555-0100");
      expect(await read([["https://junipernursing.example.com/", "Juniper Nursing Home", `${A} Juniper Nursing Home (419) 555-0100`]], phone(), { name: "Juniper Nursing Home" })).toBe("site (419) 555-0100");
      for (const [address, words] of [["410 North 8th Street, St. Louis, MO 63101", "410 N. 8th Street, St. Louis, MO 63101"], ["410 North 8th Street, Saint Louis, MO", "410 N. 8th Street, St. Louis, MO 63101"], ["1200 Saint Clair Avenue, Toledo, OH 43604", "1200 St. Clair Ave, Toledo, OH 43604"]])
        expect(await read([[`${H}/contact`, `Contact - ${NAME}`, `${words} (419) 555-0100`]], phone(), { address }), address).toBe("site (419) 555-0100");
    });

    it("OpenAI: in a long result the places that speak of the claim count, each on its own", async () => {
      const long = (words: string) => `${"Events, parking and tickets for every season. ".repeat(12)}${words} ${"Read about our kitchens and our awards. ".repeat(12)}`;
      const found = (words: string, said: string): Finding => ({ url: `${H}/contact`, title: `Contact - ${NAME}`, said, words: long(words), how: "unquoted" });
      const ask = async (findings: Finding[], over: Partial<BriefDraft>) => {
        answers("openai", { findings }, { sort: draft({ name: NAME, fields: [], ...over }) });
        return (await siteBrief({ address: A }, { settings: using("openai") })).site;
      };
      const at = found(A, `${NAME} is at ${A}.`);
      expect((await ask([at, found("Plant office 419.555.0100, weekdays", `The office phone of ${NAME} is (419) 555-0100.`)], phone(2))).contacts[0]).toMatchObject({ kind: "phone", value: "(419) 555-0100", scope: "site" });
      expect((await ask([at, found("Dana Sample, Plant Manager, leads the team", `Dana Sample is Plant Manager of ${NAME}.`)], { decisionMakers: [{ name: "Dana Sample", role: "Plant Manager", scope: "site", refs: [2] }] })).decisionMakers).toMatchObject([{ name: "Dana Sample", role: "Plant Manager" }]);
      expect((await ask([at, found("The building has 84,000 square feet", `${NAME} has 84,000 square feet.`)], { areas: [{ sqft: 84_000, kind: "building", refs: [2] }] })).areas).toMatchObject([{ sqft: 84_000, kind: "building" }]);
      // Two far places of one page aren't one: the name here and the job there make no person.
      const apart = await ask([at, found(`Dana Sample wrote this page. ${"More about soups. ".repeat(30)} Our Plant Manager is away.`, `Dana Sample is Plant Manager of ${NAME}.`)], { decisionMakers: [{ name: "Dana Sample", role: "Plant Manager", scope: "site", refs: [2] }] });
      expect([apart.decisionMakers, apart.toCheck.map((x) => x.what)]).toEqual([[], ["person"]]);
      expect(JSON.stringify(apart.toCheck)).not.toMatch(/Dana Sample/);
    });

    it("a fax, a mobile number and somebody's own line never count, however they are marked", async () => {
      for (const words of [`${A} P: (419) 555-0199 F: (419) 555-0100`, `${A} P (419) 555-0199 F (419) 555-0100`, `${A} M: (419) 555-0100`, `${A} (C) 419-555-0100`, `${A} (419) 555-0100 (mobile)`, `${A} (419) 555-0100 – cell`, `${A} Direct dial: (419) 555-0100`, `${A} Home phone (419) 555-0100`, `${A} Cell phone: (419) 555-0100`, `(419) 555-0100 fax (419) 555-0199 phone ${A}`])
        expect(await read([[`${H}/contact`, `Contact - ${NAME}`, words]], phone()), words).toBe("nothing");
    });

    it("another branch's number isn't this site's, and beside several addresses the rep is sent to the page", async () => {
      const page = (words: string, title = `Contact - ${NAME}`): Page[] => [HOME, [`${H}/contact`, title, words]];
      const Beside = (n: string) => `check: (419) 555-0100 stands on birchhallfoods.example.com beside ${n} address. Check the page.`;
      for (const words of ["9 Other Street, Dayton, OH 45402 (419) 555-0100", "9 Other Plaza, Dayton, OH 45402 (419) 555-0100", "Dayton, OH 45402 (419) 555-0100"]) expect(await read(page(words), phone(2)), words).toBe("nothing");
      expect(await read(page("(419) 555-0100 1200 Birch Hall Road Toledo (937) 555-0111 9 Other Street Dayton"), phone(2))).toBe(Beside("more than one"));
      expect(await read(page("500 Lake Street, Chicago, IL 60601 (419) 555-0100"), phone(2, "organization"))).toBe(Beside("another"));
      expect(await read(page("Headquarters: 500 Lake Street, Chicago, IL 60601 (419) 555-0100"), phone(2, "organization"))).toBe("organization (419) 555-0100");
      expect(await read([HOME, ["https://careers.birchhallfoods.example.com/", "Careers", "Questions? (419) 555-0100"]], phone(2))).toBe("organization (419) 555-0100");
    });

    it("the entry with the address counts, also when the AI names its neighbour", async () => {
      expect(await read([[`${H}/about`, `About - ${NAME}`, `${NAME} makes soups.`], [`${H}/contact`, `Contact - ${NAME}`, `${A} (419) 555-0100`]], phone(2))).toBe("site (419) 555-0100");
      expect(await read([[`${H}/about`, `About - ${NAME}`, `${NAME} makes soups.`], ["https://other.example.org/x", "Other", `Other Works, ${A} (419) 555-0100`]], phone(2))).toBe("nothing");
    });

    it("a person counts with initials, titles and letters, and beside another address is one to check", async () => {
      const who: Partial<BriefDraft> = { decisionMakers: [{ name: "Dana Sample", role: "Plant Manager", scope: "organization", refs: [2] }] };
      for (const words of ["Dana M. Sample, Plant Manager", "Plant Manager: Ms. Dana Sample", "Dana Sample, MBA, is our new Plant Manager", "DANA SAMPLE PLANT MANAGER"]) expect(await read([HOME, [`${H}/team`, `Team - ${NAME}`, words]], who), words).toBe("Dana Sample, Plant Manager");
      expect(await read([HOME, [`${H}/team`, `Team - ${NAME}`, "Dana Sample, Plant Manager. 9 Other Street, Dayton, OH 45402"]], who)).toBe("check: Dana Sample, Plant Manager, is named on birchhallfoods.example.com beside another address. Check the page.");
    });

    it("a size counts as what the page says it is", async () => {
      const size = (words: string) => read([HOME, [`${H}/about`, `About - ${NAME}`, words]], { areas: [{ sqft: 84_000, kind: "building", refs: [2] }] });
      for (const words of ["Floor plans: the building has 84,000 square feet", "In addition, our 84,000-square-foot plant is certified.", "The building has 84,000 gross square feet.", "Our facility covers 84 thousand sq. ft.", "The warehouse has 84,000 SF available for events", "The 84,000-square-foot facility serves more than 100,000 guests in July."]) expect(await size(words), words).toBe("84000 building");
      expect(await size("The parcel has 84,000 square feet.")).toBe("84000 parcel");
      for (const words of ["The plant has 84,000+ square feet.", "The plant has about 84,000 square feet."]) expect(await size(words), words).toBe("check: About 84,000 sq ft stands on birchhallfoods.example.com. Check the page.");
      for (const words of ["84,000 square feet of ballroom space", "An 84,000-square-foot expansion of the building opens in 2027.", "The building has 84,000 square feet of available space"]) expect(await size(words), words).toBe("check: 84,000 sq ft stands on birchhallfoods.example.com for a part of the building or a plan. Check the page.");
    });
  });
});
