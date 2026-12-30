import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { revisionErrors, workOrderErrors } from "../../src/lib/residential/revisions.ts";

const fence = "```";
const proposal = (...lines) =>
  [fence, "Sample findings.", "", ...lines, fence].join("\n");
const service = "♦️ Fictional repairs - WR - $3,200";
const base = ["• Sample repair", "• Sample finish", "• Sample exclusion"];
const added = "• Install a sample crawlspace access door";
const builder = proposal(service, ...base) + "\n" + added;
const original = proposal(service, ...base);
const revised = proposal(service, ...base, added);
const request = "Add a new crawlspace access door.";
const errors = (newText, text = request, locked = false) =>
  revisionErrors(original, newText, text, builder, locked);

test("WR must retain the approved price and three original bullets without a reminder", () => {
  assert.deepEqual(errors(revised), []);
  assert.deepEqual(
    errors(revised, "Include an access door without changing the price."),
    [],
  );
  assert.ok(
    errors(
      proposal(service, ...base, added, "", "♦️ Extra - WR - $400", "• Sample"),
    ).length,
  );
  assert.ok(
    errors(revised.replace("3,200", "3,600")).some((e) => e.includes("price")),
  );
  assert.deepEqual(errors(revised.replace("3,200", "3200.00")), []);
  for (const bullet of [...base, added]) {
    assert.ok(errors(revised.replace(bullet + "\n", "")).length);
  }
  assert.ok(errors(revised.replace(added, "• Add an access door")).length);
  assert.ok(errors(revised.replace(added, added + "\n" + added)).length);
  assert.ok(errors(revised, "Resend.").length);
  assert.ok(
    revisionErrors(revised, original, "Rewrite the summary.", builder, false)
      .length,
  );
  assert.deepEqual(
    revisionErrors(
      revised,
      original,
      "Remove the access door.",
      builder,
      false,
    ),
    [],
  );
});

test("only an explicit unlocked correction authorizes the corresponding customer price", () => {
  const corrected = original.replace("3,200", "3,600");
  const change = "Change WR to $3,600.";
  assert.deepEqual(errors(corrected, change), []);
  assert.ok(errors(corrected, change, true).length);
  assert.ok(errors(corrected, "VENDOR. Contractor cost $3,600.").length);
  assert.ok(errors(corrected, "Correct customer price to $3,601.").length);
  assert.deepEqual(
    errors(
      revised.replace("3,200", "3,600"),
      request + " Change WR to $3,600.",
    ),
    [],
  );
});

test("service code matching retains unrelated prices and detects dropped sections", () => {
  const second = "♦️ Fictional barrier - EX - $900\n• Sample scope";
  const both = proposal(service, ...base, "", second);
  const check = (newText, text) =>
    revisionErrors(both, newText, text, builder, false);
  assert.deepEqual(
    check(both.replace("900", "1,200"), "EX price to $1,200"),
    [],
  );
  assert.ok(check(both.replace("3,200", "1,200"), "EX price to $1,200").length);
  assert.ok(check(revised, request).length);
  assert.deepEqual(check(original, "REMOVE EX."), []);
  assert.ok(check(original, "Do not remove EX.").length);
  assert.ok(
    check(
      both.replace("3,200", "900").replace("EX - $900", "EX - $3,200"),
      "Change wording.",
    ).length,
  );
});

test("the work order includes the sold repair door once, without imposing WR on other services", () => {
  const task = "• Install crawlspace access door.";
  const crew = "WORK ORDER\n• Prime and paint new lumber.\n";
  assert.deepEqual(workOrderErrors(revised, crew + task), []);
  assert.ok(workOrderErrors(revised, crew).length);
  assert.ok(workOrderErrors(revised, crew + task + "\n" + task).length);
  assert.ok(
    workOrderErrors(revised, crew + "• Do not install access door.").length,
  );
  const multi = proposal(
    service,
    ...base,
    added,
    "",
    "♦️ Barrier - EX - $10",
    "• Sample",
  );
  const other = "WORK ORDER\n• Seal a gap.";
  assert.deepEqual(workOrderErrors(multi, other, "Sold EX only."), []);
  assert.ok(workOrderErrors(multi, other, "Sold WR and EX.").length);
});

test(
  "verified private Builder supplies the exact repair template and new door line",
  {
    skip: process.env.BASE_DIR
      ? false
      : "Set BASE_DIR to a private source directory",
  },
  async () => {
    const { DOMParser } = await import("@xmldom/xmldom");
    const { loadPair } = await import("../../src/lib/residential/sources.ts");
    const dir = process.env.BASE_DIR;
    const docs = (await readdir(dir)).filter((name) => /\.docx$/i.test(name));
    assert.equal(docs.length, 2);
    const files = await Promise.all(
      docs.map(
        async (name) => new File([await readFile(join(dir, name))], name),
      ),
    );
    const old = globalThis.DOMParser;
    globalThis.DOMParser = DOMParser;
    try {
      const { builder: text } = await loadPair(files);
      const rows = text.split("\n");
      const start = rows.findIndex((r) => r.includes(" - WR - $"));
      assert.ok(start >= 0);
      const header = rows[start].replace("$[TBD]", "$3,200");
      const first = rows.slice(start + 1, start + 4);
      const extra = rows.find((r) =>
        /^• Install .*crawlspace access door$/i.test(r),
      );
      assert.ok(extra);
      const before = proposal(header, ...first);
      const after = proposal(header, ...first, extra);
      const run = (s) => revisionErrors(before, s, request, text, false);
      assert.deepEqual(run(after), []);
      const failed = run(
        after.replace("3,200", "3,600").replace(first[2] + "\n", ""),
      );
      assert.ok(failed.some((e) => e.includes("price")));
      assert.ok(failed.some((e) => e.includes("exclusion")));
    } finally {
      globalThis.DOMParser = old;
    }
  },
);
