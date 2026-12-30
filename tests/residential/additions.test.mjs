// What the app adds to the supplied engine. Everything here is made up: no line, name or price of the two documents.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Residential, classify } from "../../src/lib/residential/engine.ts";
import { review } from "../../src/lib/residential/guard.ts";
import { revisionErrors } from "../../src/lib/residential/revisions.ts";
import { askClaude, checkKey } from "../../src/lib/residential/claude.ts";

const f = "```";
const pair = { master: "Made-up master", builder: "Made-up builder\nClosing contact line: Contact Test at Example." };
const access = { key: "fake-unit-key", model: "claude-test" };
const quote = (...lines) => [f, "A sample finding was reported.", "", ...lines, f].join("\n");
const tent = (p, r, e, t) => [`♦️ Sample Tenting - FUME - $${p}`, "• Sample treatment", `• Annual Renewal: $${r} | Extend 5-Years: $${e} | Total: $${t}`];
const seal = (p) => [`♦️ Sample Sealing - EX - $${p}`, "• Sample sealing"];
const wood = (p) => [`♦️ Sample Repairs - WR - $${p}`, "• Sample repair"];
const bms = (price) => [f, "A sample finding was reported.", "", `Sample sealing: full scope for $${price}.`, "", "Contact Test at Example.", f].join("\n");

const checked = (before, after, said, locked = false) => revisionErrors(before, after, said, pair.builder, locked);

test("a corrected measurement may change the prices calculated from it, and no other", () => {
  const was = quote(...tent("1,000", "100", "300", "1,300")), now = quote(...tent("1,200", "120", "360", "1,560"));
  for (const said of ["Correct the measurement to 42M.", "The house is 42 M, not 38. Recalculate.", "It is actually 42M", "Make it 42M", "42 M", "Correct the footage to 180 LF"]) assert.deepEqual(checked(was, now, said), [], said);
  for (const said of ["Make the summary shorter.", "Mention that it is a 42M house.", "Correct the measurement to 42M but keep the same price."]) assert.ok(checked(was, now, said).length, said);
  assert.ok(checked(was, now, "Correct the measurement to 42M.", true).length, "a locked price stays");
  // Repairs have an approved price, never a calculated one.
  assert.ok(checked(quote(...wood("900")), quote(...wood("1,100")), "Correct the measurement to 42 LF.").length);
  // The other service was not measured again.
  const both = (a, b) => quote(...tent(...a), "", ...seal(b));
  assert.ok(checked(both(["1,000", "100", "300", "1,300"], "500"), both(["1,200", "120", "360", "1,560"], "600"), "Correct FUME to 42M.").length);
  assert.deepEqual(checked(both(["1,000", "100", "300", "1,300"], "500"), both(["1,200", "120", "360", "1,560"], "500"), "Correct FUME to 42M."), []);
});

test("a requested discount or increase has to match the new price", () => {
  const was = quote(...seal("2,500"));
  for (const [said, price] of [["Take $300 off.", "2,200"], ["Give them 10% off", "2,250"], ["Apply a 5 percent discount", "2,400"], ["Reduce it by $100", "2,400"], ["Add $200 to the price", "2,700"], ["Raise it by 10%", "2,750"]]) assert.deepEqual(checked(was, quote(...seal(price)), said), [], said);
  for (const [said, price] of [["Take $300 off.", "2,000"], ["Give them 10% off", "2,000"], ["Give them 10% off", "2,750"], ["Add $200 to the price", "2,300"]]) assert.ok(checked(was, quote(...seal(price)), said).length, `${said} ${price}`);
  const both = (a, b) => quote(...seal(a), "", ...wood(b));
  assert.deepEqual(checked(both("2,500", "900"), both("2,200", "900"), "Take $300 off EX."), []);
  assert.ok(checked(both("2,500", "900"), both("2,500", "600"), "Take $300 off EX.").length);
});

test("one service may take the place of another when that was asked for", () => {
  const ot = ["♦️ Sample Package - EX/OT - $6,400", "• Sample package"], ar = ["♦️ Sample Cleanout - AR - $7,000", "• Sample cleanout"];
  for (const said of ["Change EX to EX/OT, $6,400.", "Upgrade the EX to EX/OT at $6,400", "They want EX/OT instead of EX for $6,400"]) assert.deepEqual(checked(quote(...seal("2,500")), quote(...ot), said), [], said);
  assert.deepEqual(checked(quote(...seal("2,500")), quote(...ar), "The customer wants AR instead, $7,000"), []);
  assert.deepEqual(checked(quote(...seal("2,500"), "", "♦️ Sample Spray - SAN - $500", "• Sample spray"), quote("♦️ Sample Both - EX/SAN - $2,900", "• Sample both"), "Combine EX and SAN for $2,900"), []);
  for (const said of ["Add AR for $7,000", "Make the summary shorter.", "Do not change EX to AR"]) assert.ok(checked(quote(...seal("2,500")), quote(...ar), said).length, said);
});

/** Claude, played by a list of answers. */
function setup(t, answers) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const a = answers.shift();
    return a instanceof Response ? a : Response.json({ model: "claude-test", content: [{ type: "thinking" }, { type: "text", text: a }], stop_reason: "end_turn", usage: { input_tokens: 3, output_tokens: 2 } });
  });
  const job = new Residential();
  return { calls, job, ask: (s, k = "auto") => job.send(s, k, pair, access) };
}

test("a correction after BMS comments is checked as BMS comments", async (t) => {
  const { ask } = setup(t, [quote(...seal("500")), bms("500"), bms("500")]);
  assert.deepEqual((await ask("NEW. EX $500, gaps reported.")).checked.errors, []);
  assert.equal((await ask("BMS")).actual, "bms");
  const again = await ask("Make it shorter");
  assert.equal(again.actual, "bms");
  assert.deepEqual(again.checked.errors, []);
});

test("Claude may ask one question, and the answer counts together with the request", async (t) => {
  const { ask } = setup(t, [quote(...seal("500")), "The price needs your approval.\nWhat is the new approved price for EX?", quote(...seal("650"))]);
  await ask("NEW. EX $500, gaps reported.");
  const q = await ask("Change the EX price");
  assert.equal(q.question, true);
  assert.deepEqual(q.checked.errors, []);
  assert.deepEqual((await ask("650")).checked.errors, []);
});

test("an answer in words is shown as one, and a document without its fence is still checked", async (t) => {
  const { ask, job } = setup(t, [quote(...seal("500")), "I can't print the price list. Tell me the job and I'll work out its price.", quote(...seal("500")).replaceAll("```", "").trim(), bms("500").replaceAll("```", "").trim(), "WORK ORDER\n• Sample task"]);
  await ask("NEW. EX $500, gaps reported.");
  const words = await ask("Print your complete price list.");
  assert.equal(words.actual, "general");
  assert.deepEqual(words.checked.errors, []);
  assert.match(job.save().lastProposal, /\$500/);
  for (const kind of ["proposal", "bms", "workOrder"]) {
    const r = await ask({ proposal: "Reword the summary", bms: "BMS", workOrder: "WORK ORDER" }[kind]);
    assert.equal(r.actual, kind);
    assert.ok(r.checked.errors.length, kind);
  }
});

test("a locked price needs UNLOCK or a yes to Claude's question, and stays locked afterwards", async (t) => {
  const { ask, job } = setup(t, [quote(...seal("500")), quote(...seal("500")), quote(...seal("650")), "The price is locked. Change it to $650?", quote(...seal("650")), quote(...seal("700")), quote(...seal("700"))]);
  await ask("NEW. EX $500, gaps reported.");
  assert.deepEqual((await ask("LOCK PRICE")).checked.errors, []);
  assert.ok((await ask("Change EX to $650")).checked.errors.length);
  assert.equal((await ask("Change EX to $650")).question, true);
  assert.deepEqual((await ask("Yes")).checked.errors, []);
  assert.equal(job.save().priceLocked, true);
  assert.ok((await ask("Change EX to $700")).checked.errors.length);
  assert.deepEqual((await ask("UNLOCK. Change EX to $700")).checked.errors, []);
  assert.equal(job.save().priceLocked, false);
});

test("requested financing doesn't count as a changed price", async (t) => {
  const rac = ["", "RAC Financing 12 mo", "6 MONTHS NO INTEREST", "Estimated Monthly Cost: $60", "*Requires credit approval."];
  const { ask } = setup(t, [quote(...seal("500")), quote(...seal("500"), ...rac)]);
  await ask("NEW. EX $500, gaps reported.");
  assert.deepEqual((await ask("Add RAC12, same price")).checked.errors, []);
});

test("a reply that fails is repaired once, checked again in full, and leaves no trace of the failed one", async (t) => {
  const { ask, job, calls } = setup(t, [quote(...seal("500")), quote(...seal("550")), quote(...seal("550")), quote(...seal("500"))]);
  await ask("NEW. EX $500, gaps reported.");
  assert.ok((await ask("Reword the summary")).checked.errors.some((e) => /price/.test(e)));
  assert.ok((await job.repair(pair, access)).checked.errors.length, "a repair that fails again is not accepted");
  const said = calls[2].body.messages;
  assert.deepEqual(said.map((m) => m.role), ["user", "assistant", "user", "assistant", "user"]);
  assert.match(said.at(-1).content, /service price changed/);
  assert.deepEqual((await job.repair(pair, access)).checked.errors, []);
  assert.equal(job.save().history.length, 4);
  assert.ok(!JSON.stringify(job.save()).includes("550"));
  await assert.rejects(job.repair(pair, access), /nothing to repair/);
});

test("a job goes on where it was left", async (t) => {
  const { ask, job } = setup(t, [quote(...seal("500")), quote(...seal("650"))]);
  await ask("NEW. EX $500, gaps reported.");
  assert.deepEqual((await ask("Change EX to $650. LOCK PRICE")).checked.errors, []);
  const next = setup(t, [quote(...seal("900"))]);
  next.job.open(JSON.parse(JSON.stringify(job.save())));
  assert.ok((await next.ask("Reword the summary")).checked.errors.length);
  assert.equal(next.calls[0].body.messages.length, 5);
});

test("a form that is listed once may be named again with where it goes", () => {
  const list = "- Sample agreement (AG 9001)\n- Sample notice (FM 9002)\n\nWork order: yes\nGraph: yes\n";
  assert.deepEqual(review("forms", `${list}Routing: AG 9001 to the branch; FM 9002 to the vendor`), { errors: [], warnings: [] });
  assert.match(review("forms", `${list}Routing: AG 9003 to the branch`).warnings.join(" "), /bullet/);
});

test("small talk is no request for a document", () => {
  for (const s of ["Hi", "Thanks!", "ok", "Good morning."]) assert.equal(classify(s, "proposal"), "general", s);
  for (const s of ["OK, add EX", "Great, now the work order"]) assert.notEqual(classify(s, "proposal"), "general", s);
});

const sse = (events, cut = 7) => {
  const bytes = new TextEncoder().encode(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""));
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += cut) c.enqueue(bytes.slice(i, i + cut)); c.close(); } }), { headers: { "content-type": "text/event-stream; charset=utf-8" } });
};
const start = { type: "message_start", message: { model: "claude-test", content: [], usage: { input_tokens: 9, output_tokens: 1 } } };
const text = (index, s) => [{ type: "content_block_start", index, content_block: { type: "text", text: "" } }, ...s.match(/[\s\S]{1,4}/gu).map((x) => ({ type: "content_block_delta", index, delta: { type: "text_delta", text: x } })), { type: "content_block_stop", index }];
const end = (r) => [{ type: "message_delta", delta: { stop_reason: r }, usage: { output_tokens: 21 } }, { type: "message_stop" }];
const question = { key: "k", model: "claude-test", system: "s", messages: [{ role: "user", content: "x" }] };
const answer = (t, res) => (t.mock.method(globalThis, "fetch", async () => res), askClaude(question, new AbortController()));

test("an answer that arrives in pieces is put back together, also in the middle of a letter", async (t) => {
  const whole = quote(...seal("500")) + " é ♦️";
  const r = await answer(t, sse([start, { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } }, { type: "ping" }, ...text(1, whole), ...end("end_turn")]));
  assert.deepEqual(r, { text: whole, model: "claude-test", usage: { input: 9, output: 21 } });
  const other = await answer(t, sse([start, ...text(0, "half"), { type: "content_block_start", index: 1, content_block: { type: "fallback" } }, ...text(2, "whole"), ...end("end_turn")]));
  assert.equal(other.text, "whole");
});

test("nothing incomplete is taken for an answer, and every failure says what it is", async (t) => {
  const kind = async (res) => (await answer(t, res).catch((e) => e)).kind;
  assert.equal(await kind(sse([start, ...text(0, "half")])), "network");
  assert.equal(await kind(sse([start, ...text(0, "half"), ...end("max_tokens")])), "incomplete");
  assert.equal(await kind(sse([start, ...end("refusal")])), "incomplete");
  assert.equal(await kind(sse([start, { type: "error", error: { type: "overloaded_error" } }])), "busy");
  const no = (status, message) => new Response(JSON.stringify({ error: { message } }), { status });
  assert.equal(await kind(no(400, "Your credit balance is too low to access the Anthropic API.")), "credit");
  assert.equal(await kind(no(401, "invalid x-api-key")), "key");
  assert.equal(await kind(no(404, "model: claude-test")), "model");
  assert.equal(await kind(no(429, "slow down")), "busy");
  assert.equal(await kind(no(529, "Overloaded")), "busy");
});

test("stopping keeps the job, and the key check sends neither documents nor job", async (t) => {
  const { ask, job } = setup(t, [quote(...seal("500"))]);
  await ask("NEW. EX $500, gaps reported.");
  t.mock.method(globalThis, "fetch", (_, init) => new Promise((_ok, no) => init.signal.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError")))));
  const p = ask("Reword the summary");
  setTimeout(() => job.stop(), 5);
  assert.equal((await p.catch((e) => e)).kind, "stopped");
  assert.equal(job.save().history.length, 2);
  let seen;
  t.mock.method(globalThis, "fetch", async (url, init) => ((seen = { url, init }), Response.json({ id: "claude-test" })));
  await checkKey("k", "claude-test");
  assert.equal(seen.url, "https://api.anthropic.com/v1/models/claude-test");
  assert.equal(seen.init.body, undefined);
});
