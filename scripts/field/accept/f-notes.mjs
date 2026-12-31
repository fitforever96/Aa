// The rep's own notes on their way into a proposal: read once more, chosen, confirmed, and nothing else in the proposal moves.
import { connect } from "../../maps/ai.mjs";
import { download } from "../../maps/paper.mjs";
import { LOT } from "./sources.mjs";
import { field, inside, made, put, quiet, seed, setClock, sleep, stored, until, visit } from "./stage.mjs";

export const engines = ["chromium", "webkit"];
const NOTES = "Dock door 3 has a gap at the bottom.\nWaste corral is open on the north side. Ask Casey who closes it.";
/** Everything of a proposal but its internal notes and the time of its last change, as one text. */
const rest = (p) => JSON.stringify(p, (k, x) => (["internalNotes", "updatedAt"].includes(k) ? undefined : x));

function rows() {
  const [diner, works, depot] = made();
  const at = (p, line1, city, state, zip) => (Object.assign(p.property.address, { line1, city, state, zip }), p);
  at(works, "300 Example Avenue", "Detroit", "MI", "48201");
  at(depot, "300 EXAMPLE AVE", "Detroit", "MI", "48201");
  depot.customer.name = depot.property.name = "Northline Sold Goods";
  depot.sold = { version: 1, at: "2026-12-20T15:00:00.000Z", snapshot: structuredClone({ ...depot, sold: null }) };
  return [diner, works, depot];
}

export default async function run(t, { engine, profile }) {
  const size = engine === "webkit" ? "iphone" : "desktop", start = rows();
  let v = await visit(profile, { size });
  t.watch(v.page);
  await seed(v.page, v.base, start);
  const get = (id) => stored(v.page, "proposals", id), all = () => stored(v.page, "proposals");
  const dialog = () => v.page.getByRole("dialog", { name: "Add your notes to a proposal" });
  let w = await field(v, "site", `${LOT.address}, Detroit, MI`);
  await w.see("#overview h2", 15_000);
  const open = async () => {
    await w.$("#siteTabs [data-v=walk]").click();
    await w.$("#facts [data-a=handoff]").click();
    await dialog().waitFor({ timeout: 8000 });
    await until(async () => (await dialog().getByText("Reading your proposals").count()) === 0);
  };
  const row = (name) => dialog().locator("label").filter({ hasText: name });
  const confirm = () => dialog().getByRole("button", { name: /Add to internal notes|Start the draft/ });
  /** The page is alive: the frame is there, the menu answers and nothing has thrown. */
  const alive = async (when) => t.ok(`The page is all right after ${when}`, !v.faults().length && (await v.page.locator("iframe[src*='intelligence/']").count()) === 1 && /300 EXAMPLE AVE/i.test(await w.text("#overview")), v.faults().join(" | ") || (await v.page.locator("body").innerText()).slice(0, 200));

  // ── Written, and asked for without anything written
  await w.$("#siteTabs [data-v=walk]").click();
  await w.$("#facts [data-a=handoff]").click();
  await t.reads("Without an observation nothing opens, and it says why", () => w.text("#toast"), /Write down your own observations first/);
  await w.$("#observations").fill(NOTES);
  await w.$("#facts [data-step='0']").check({ force: true });
  await t.reads("What is typed is kept on the device at once", () => w.text("#noteState"), /Kept on this device/);

  // ── Closed without saving, in every way there is, twice in a row
  for (const [how, close] of [["Cancel", () => dialog().getByRole("button", { name: "Cancel" }).click()], ["Escape", () => v.page.keyboard.press("Escape")], ["Cancel again", () => dialog().getByRole("button", { name: "Cancel" }).click()]]) {
    await open();
    await close();
    await t.ok(`${how} closes the dialog`, await dialog().waitFor({ state: "hidden", timeout: 5000 }).then(() => true, () => false));
    await sleep(300);
    await alive(how);
  }
  await t.reads("The workspace says that nothing was added", () => w.text("#toast"), /No notes added/);
  await t.ok("The notes are still there, and no proposal was touched", (await w.$("#observations").inputValue()) === NOTES && JSON.stringify(await all()) === JSON.stringify([...start].sort((a, b) => a.id.localeCompare(b.id))));

  // ── The dialog
  await open();
  await t.ok("The dialog shows the site, the address and exactly what was written", (await dialog().getByLabel("What you wrote").inputValue()) === NOTES && /300 EXAMPLE AVE, Detroit, MI/i.test(await dialog().innerText()));
  await t.ok("Nothing is chosen beforehand and nothing can be saved yet", (await dialog().locator("input[type=radio]:checked").count()) === 0 && !(await confirm().isEnabled()));
  await t.ok("The proposal at this address is marked", /This address/i.test(await row("Meridian Works").innerText()));
  await t.ok("A sold proposal at this address isn't offered, and it says why", (await row("Northline Sold Goods").count()) === 0 && /Northline Sold Goods is sold, and what was sold stays as it is/.test(await dialog().innerText()), (await dialog().innerText()).slice(-400));
  await row("Birch Street Diner").click();
  await t.reads("Another address is pointed out before anything is saved", () => dialog().innerText(), /This proposal is for another address/);
  await row("Meridian Works").click();
  await t.reads("The right one takes the warning away", () => dialog().innerText(), (x) => !/another address/.test(x));
  await dialog().screenshot({ path: undefined }).catch(() => {});

  // ── Changed in a second window meanwhile
  const other = await v.more();
  await quiet(other, v.base);
  const now = await stored(other, "proposals", "works");
  await put(other, "proposals", [{ ...now, title: "Changed in the other window", updatedAt: new Date(Date.parse(now.updatedAt) + 60_000).toISOString() }]);
  await confirm().click();
  await t.reads("A proposal that changed in another window takes nothing, and the dialog says so", () => dialog().innerText(), /changed in another window, so nothing was added yet/);
  await t.ok("The words are still in the dialog", (await dialog().getByLabel("What you wrote").inputValue()) === NOTES && !(await get("works")).internalNotes.includes("Dock door 3"));

  // ── A save that fails
  await v.page.evaluate(() => {
    globalThis.realPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      if (this.name === "proposals") throw new DOMException("No room", "QuotaExceededError");
      return realPut.apply(this, a);
    };
  });
  await row("Meridian Works").click();
  await confirm().click();
  await t.reads("When the device can't store it, the words stay and it can be tried again", () => dialog().innerText(), /couldn.t be saved\. They are still here\. Try again/);
  await v.page.evaluate(() => void (IDBObjectStore.prototype.put = realPut));
  const before = await get("works");

  // ── Saved, with two quick taps
  await confirm().dblclick().catch(() => {});
  await t.ok("Saved, the dialog closes", await dialog().waitFor({ state: "hidden", timeout: 8000 }).then(() => true, () => false));
  await alive("saving");
  const after = await until(() => get("works"), (p) => p?.internalNotes.includes("Dock door 3"));
  await t.ok("Two taps add the notes once, under a heading with day and place, below what was there", after.internalNotes.startsWith(before.internalNotes.trimEnd()) && after.internalNotes.split("Dock door 3").length === 2 && /Field notes, Dec 31, 2026/.test(after.internalNotes) && /300 EXAMPLE AVE/i.test(after.internalNotes), after.internalNotes);
  await t.ok("Nothing else in the proposal has changed: every price, time, count, text and key", rest(after) === rest(before));
  await t.ok("The other proposals weren't touched", JSON.stringify(await get("diner")) === JSON.stringify(start[0]) && JSON.stringify(await get("depot")) === JSON.stringify(start[2]));
  await t.reads("The brief says that the notes are in a proposal", () => w.text("#noteState"), /Added to a proposal/);
  await open();
  await row("Meridian Works").click();
  await confirm().click();
  await dialog().waitFor({ state: "hidden", timeout: 8000 });
  await sleep(300);
  await t.ok("The same notes a second time are not added twice", (await get("works")).internalNotes.split("Dock door 3").length === 2);
  await alive("saving a second time");

  // ── A new proposal, also with two quick taps
  await w.$("#observations").fill(`${NOTES}\nSecond visit: door 3 is fixed.`);
  await open();
  await row("New proposal for this site").click();
  await confirm().dblclick().catch(() => {});
  await dialog().waitFor({ state: "hidden", timeout: 8000 });
  await sleep(500);
  const drafts = (await all()).filter((p) => !start.some((s) => s.id === p.id)), draft = drafts[0];
  await t.ok("Two taps start one new draft, not two", drafts.length === 1, drafts.length);
  await t.ok("It has the name, the address and the notes", !!draft && /300 EXAMPLE AVE/i.test(draft.property.address.line1) && draft.property.address.city === "Detroit" && draft.internalNotes.includes("door 3 is fixed"), JSON.stringify(draft?.property?.address));
  // The service line every new proposal starts with is there, empty.
  await t.ok("and no size, no time, no price and no equipment from a public record", !!draft && !JSON.stringify({ ...draft, internalNotes: "" }).includes(String(LOT.floor)) && draft.property.squareFeet === null && draft.programs.every((p) => !p.equipment.length && p.pricing.recurringOverride === null && p.labor.minutes === null), JSON.stringify(draft?.programs)?.slice(0, 300));
  await alive("a new draft");

  // ── Leaving with notes that are in no proposal
  await w.$("#observations").fill("Something new that is nowhere yet.");
  await sleep(300);
  const menu = size === "desktop" ? v.page.getByRole("link", { name: "Library" }).first() : v.page.getByRole("link", { name: "Library" }).last();
  await menu.click();
  await t.ok("Leaving with new notes asks first", await v.page.getByRole("dialog", { name: /notes aren.t in a proposal yet/ }).waitFor({ timeout: 5000 }).then(() => true, () => false));
  await v.page.getByRole("button", { name: "Stay" }).click();
  await t.ok("Stay stays", /300 EXAMPLE AVE/i.test(await w.text("#overview")) && (await w.$("#observations").inputValue()).startsWith("Something new"));
  await v.page.reload();
  w = await inside(v.page, "site");
  await w.see("#overview h2", 15_000);
  await w.$("#siteTabs [data-v=walk]").click();
  await t.ok("After a reload the notes and the checkmark are still there", (await w.$("#observations").inputValue()).startsWith("Something new") && (await w.$("#facts [data-step='0']").isChecked()), await w.$("#observations").inputValue());
  await t.ok("The notes were in no request to anybody", !v.src.asked.some((a) => /Dock door|corral|door 3|Something new|PRIVATE/.test(decodeURIComponent(a.url) + a.body)));
  await t.ok("No errors on the page", !v.faults().length, v.faults().join(" | "));
  const noted = await all();
  await v.end();
  if (engine === "webkit") return;

  // ── The quote, the PDF and what the AI is told: the same before and after, byte for byte
  const files = [], asks = [];
  for (const set of [noted.map((p) => (p.id === "works" ? { ...p, internalNotes: before.internalNotes } : p)), noted]) {
    const x = await visit(profile, { answers: { claude: () => ({ status: 400, json: { type: "error", error: { type: "invalid_request_error", message: "made up" } } }) } });
    await setClock(x.ctx, "2026-12-31T18:00:00.000Z", true);
    await seed(x.page, x.base, set);
    await connect(x.page);
    await x.page.goto(`${x.base}/proposal?id=works&step=7`);
    files.push(await download(x.page, `f-works-${files.length}`));
    await x.page.goto(`${x.base}/compose?id=works`);
    await x.page.getByLabel("Message the proposal engine").fill("Make the summary shorter.");
    await x.page.getByRole("button", { name: "Send", exact: true }).click();
    await until(() => x.src.paid().some((a) => a.body), Boolean, 20_000);
    asks.push(x.src.paid().filter((a) => a.body).map((a) => a.body.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "ID")));
    await x.end();
  }
  await t.ok("The customer's PDF is the same file, byte for byte", files[0].bytes.equals(files[1].bytes), `${files[0].bytes.length} and ${files[1].bytes.length} bytes`);
  await t.ok("The AI was asked about the proposal", asks[0].length > 0 && asks[1].length > 0 && asks[0][0].length > 2000, asks.map((a) => a.length).join());
  await t.ok("and was told the same, byte for byte, without a word of the notes", JSON.stringify(asks[0][0]) === JSON.stringify(asks[1][0]) && !/Dock door|corral/.test(asks[1].join("")), `${asks[0][0]?.length} and ${asks[1][0]?.length} characters`);
}
