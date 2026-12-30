import { test } from "node:test";
import assert from "node:assert/strict";
import { Residential, classify } from "../../src/lib/residential/engine.ts";
const pair = {
  master: "A private fixture",
  builder: "B private fixture\nClosing contact line: Contact Test at Example.",
};
const options = { key: "fake-unit-key", model: "claude-test" };
const fence = String.fromCharCode(96).repeat(3);
const quote = [
  fence,
  "Sample finding.",
  "",
  "♦️ Sample - WR - $2,000",
  "• Sample work",
  fence,
].join("\n");
function setup(t) {
  const job = new Residential();
  const calls = [];
  let text = quote;
  const fake = t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init, data: JSON.parse(init.body) });
    return Response.json({
      content: [
        { type: "thinking", thinking: "not output" },
        { type: "text", text },
      ],
      stop_reason: "end_turn",
    });
  });
  return {
    calls,
    job,
    reply: (s) => {
      text = s;
    },
    ask: (s, k = "proposal") => job.send(s, k, pair, options),
    fake,
  };
}
test("only the current job, verified pair and intended endpoint enter each turn", async (t) => {
  const { calls, ask } = setup(t);
  const first = await ask("NEW. Blue house, WR.");
  assert.equal(first.raw, quote);
  await ask("CHANGE. Correct the description.");
  assert.equal(calls.length, 2);
  assert.equal(calls[1].data.messages[1].content, quote);
  for (const { url, init, data } of calls) {
    assert.equal(url, "https://api.anthropic.com/v1/messages");
    assert.equal(init.headers["x-api-key"], options.key);
    assert(
      init.headers["anthropic-dangerous-direct-browser-access"] === "true",
    );
    assert(
      data.system.includes(pair.master) && data.system.includes(pair.builder),
    );
    assert(!init.body.includes(options.key));
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
  }
});
test("NEW limits context and a bare New uses only the preceding substantive intake", async (t) => {
  const { calls, ask, job } = setup(t);
  await assert.rejects(ask("New"), /verified findings/);
  assert.equal(calls.length, 0);
  await ask("NEW. Blue house, WR.");
  await ask("KEEP ALL, change wording only");
  await ask("New");
  assert.deepEqual(calls[2].data.messages, [
    { role: "user", content: "NEW. Blue house, WR." },
  ]);
  await ask("NEW. Yellow house, WR.");
  assert.equal(calls[3].data.messages.length, 1);
  assert(!calls[3].init.body.includes("Blue"));
  job.reset();
  assert(!job.hasJob);
  await assert.rejects(ask("New"), /verified findings/);
});
test("price drift or incomplete output cannot overwrite the prior draft", async (t) => {
  const { ask, reply, calls } = setup(t);
  await ask("NEW. Blue house, WR.");
  reply(quote.replace("2,000", "3,000"));
  assert(
    (await ask("Keep the approved price unchanged")).checked.errors.length,
  );
  reply("partial");
  assert((await ask("change scope")).checked.errors.length);
  reply(quote);
  await ask("REVISE. Change the wording");
  assert.equal(calls[3].data.messages.length, 3);
  assert(!calls[3].init.body.includes("$3,000"));
});
test("a wrong closing contact cannot become current BMS", async (t) => {
  const { ask, reply, job } = setup(t);
  reply(
    [
      fence,
      "Notes.",
      "",
      "Repairs $500.",
      "",
      "Contact Other at Example.",
      fence,
    ].join("\n"),
  );
  assert(
    (await ask("BMS", "bms")).checked.errors.some((s) => s.includes("contact")),
  );
  assert(!job.hasJob);
});
test("no retry for rejected, interrupted, or truncated calls", async (t) => {
  const { fake, ask, job } = setup(t);
  fake.mock.mockImplementationOnce(
    async () => new Response("", { status: 401 }),
  );
  await assert.rejects(ask("Example case"), /permissions/);
  fake.mock.mockImplementationOnce(async () =>
    Response.json({
      content: [{ type: "text", text: quote }],
      stop_reason: "max_tokens",
    }),
  );
  await assert.rejects(ask("Example case"), /finish/);
  fake.mock.mockImplementationOnce(async () => {
    throw Error("private error");
  });
  await assert.rejects(ask("Example case"), /could not be reached/);
  assert(!job.hasJob);
  assert.equal(fake.mock.callCount(), 3);
});
test("reset invalidates pending response and blocks concurrent writes", async (t) => {
  const { ask, job, fake } = setup(t);
  let done;
  fake.mock.mockImplementationOnce(() => new Promise((r) => (done = r)));
  const p = ask("NEW. First job");
  await assert.rejects(ask("another message"), /one request/);
  job.reset();
  done(
    Response.json({
      content: [{ type: "text", text: quote }],
      stop_reason: "end_turn",
    }),
  );
  await assert.rejects(p, /finish/);
  assert(!job.hasJob);
});
test("distinct routing", () => {
  assert.equal(classify("WORK ORDER. Include verified tasks"), "workOrder");
  assert.equal(classify("BMS"), "bms");
  assert.equal(classify("FORMS"), "forms");
  assert.equal(classify("What is a placeholder?"), "general");
  assert.equal(classify("CHANGE ONLY"), "proposal");
});
