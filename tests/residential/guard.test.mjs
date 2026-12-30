// Synthetic layout tests only. These examples do not supply job facts or authority.
import { test } from "node:test";
import assert from "node:assert/strict";
import { review } from "../../src/lib/residential/guard.ts";

const fence = String.fromCharCode(96).repeat(3);
const blocked = (...lines) => [fence, ...lines, fence].join("\n");
const finding = "The inspection documented a sample condition.";
const head = "♦️ Sample service - WR - $12.34";
const quote = blocked(finding, "", head, "• Example scope");
const works = [
  "WORK ORDER",
  "• Complete the approved work in the designated area",
  "• Capture before and after photos",
  "• Verify completion of approved work",
  "• Check out with the customer to ensure satisfaction.",
];
const closing = "Contact [representative] at [approved channel].";
const service = "Example service for $12.34.";
const service2 = "Second example for $2.01.";
const comments = (...services) =>
  blocked([finding, ...services, closing].join("\n\n"));
const errors = (raw, kind = "proposal") => review(kind, raw).errors;
const warnings = (raw, kind = "proposal", prior) =>
  review(kind, raw, prior).warnings;

test("a single bare fence starts at the first character and ends at the last", () => {
  assert.deepEqual(review("proposal", quote.replaceAll("\n", "\r\n")), {
    errors: [],
    warnings: [],
  });
  for (const text of [
    quote + "\n",
    "Here\n" + quote,
    quote + "\nDone",
    quote + "\n" + quote,
    " " + quote,
    quote.replace(fence, fence + "txt"),
    quote.slice(0, -1),
    blocked(""),
  ])
    assert.ok(errors(text).length);
  assert.ok(errors(works.join("\n"), "workOrder").length);
  assert.ok(errors([finding, service, closing].join("\n\n"), "bms").length);
});

test("questions, forms and general answers do not inherit proposal requirements", () => {
  const q = review("proposal", "Which price was approved?");
  assert.equal(q.errors.length, 0);
  assert.match(q.warnings.join(" "), /clarification/);
  assert.deepEqual(review("general", "Ordinary answer."), {
    errors: [],
    warnings: [],
  });
  assert.ok(errors("", "general").length);
  const list =
    "• AG 0000 Sample agreement\nWork orders pending\nGraph pending\nRouting pending";
  assert.deepEqual(review("forms", list), { errors: [], warnings: [] });
  assert.match(
    warnings("AG 0000 Sample agreement", "forms").join(" "),
    /bullet/,
  );
  assert.match(
    warnings("AG 0000 Sample agreement", "forms").join(" "),
    /graph/,
  );
});

test("proposal summary, service heading and bullet placement are checked independently", () => {
  assert.match(errors(blocked(head, "• Detail")).join(" "), /findings/);
  assert.match(errors(quote.replace(finding, "Summary")).join(" "), /findings/);
  assert.match(
    errors(quote.replace(finding, "Findings\ncontinued")).join(" "),
    /findings/,
  );
  assert.match(errors(quote.replace(head, "Name only")).join(" "), /diamond/);
  assert.match(errors(quote.replace(" - WR", "")).join(" "), /heading/);
  assert.match(errors(quote.replace("•", "\n•")).join(" "), /directly/);
  assert.match(
    errors(quote.replace("scope", "scope\nAdditional scope")).join(" "),
    /bullet/,
  );
  assert.match(
    errors(blocked(finding, head, "• Scope", head, "• Another")).join(" "),
    /blank line/,
  );
  assert.deepEqual(
    errors(blocked(finding, head, "• Scope", "", head, "• Another")),
    [],
  );
});

test("70 graphemes include bullet and space, combined characters count once", () => {
  for (const unit of ["x", "a\u0301", "👩🏽‍🔧", "♦️"]) {
    assert.deepEqual(
      errors(blocked(finding, head, "• " + unit.repeat(68))),
      [],
    );
    assert.match(
      errors(blocked(finding, head, "• " + unit.repeat(69))).join(" "),
      /70/,
    );
  }
});

test("32 logical lines count blank lines and omit fence delimiters", () => {
  const lines = [
    finding,
    "",
    head,
    ...Array.from({ length: 29 }, (_, i) => "• Scope " + i),
  ];
  assert.equal(lines.length, 32);
  assert.deepEqual(errors(blocked(...lines)), []);
  assert.match(errors(blocked(...lines, "• Additional")).join(" "), /32/);
});

test("expanded scope may exceed the default count but every bullet is measured", () => {
  const lines = [finding, head, "• First", "• Second", "• Third"];
  const expanded = blocked(...lines, "• Add a crawlspace access door.");
  assert.deepEqual(review("proposal", expanded), { errors: [], warnings: [] });
  assert.match(
    warnings(blocked(...lines, "• Fourth")).join(" "),
    /extra bullets/,
  );
  assert.match(
    errors(blocked(...lines, "• " + "Z".repeat(80))).join(" "),
    /70/,
  );
});

test("unresolved amounts are distinct from blank currency and grand totals", () => {
  const pending = review("proposal", quote.replace("12.34", "[TBD]"));
  assert.deepEqual(pending.errors, []);
  assert.match(pending.warnings.join(" "), /placeholders/);
  assert.match(errors(quote.replace("12.34", "")).join(" "), /bare dollar/);
  assert.match(
    errors(quote.replace("Example scope", "Grand total: $12.34")).join(" "),
    /cross-service/,
  );
});

test("displayed plan arithmetic uses exact cents and leaves unknown amounts unresolved", () => {
  const line =
    "• Annual Renewal: $1.21 | Extend 5-Years: $3.63 | Total: $15.97";
  const plan = blocked(finding, head.replace("WR", "DDT"), "• Scope", line);
  assert.deepEqual(errors(plan), []);
  assert.match(
    errors(plan.replace("3.63", "3.64")).join(" "),
    /annual renewals/,
  );
  assert.match(errors(plan.replace("15.97", "15.98")).join(" "), /plan total/);
  assert.deepEqual(errors(plan.replace("3.63", "[TBD]")), []);
});

test("financing headings cannot precede service sections or omit the qualifier", () => {
  const incomplete = [
    "RAC Financing [Term] mo",
    "3 MONTHS NO INTEREST",
    "Estimated Monthly Cost: $[TBD]",
  ];
  assert.match(
    errors(blocked(finding, head, "• Scope", ...incomplete)).join(" "),
    /financing/,
  );
  assert.match(
    errors(blocked(finding, ...incomplete, head, "• Scope")).join(" "),
    /financing/,
  );
});

test("a revision highlights changes in prices, services or order without guessing intent", () => {
  assert.match(
    warnings(quote.replace("12.34", "12.35"), "proposal", quote).join(" "),
    /prices/,
  );
  assert.match(
    warnings(quote.replace("WR", "SAN/EX"), "proposal", quote).join(" "),
    /codes/,
  );
  assert.deepEqual(
    warnings(
      quote.replace("Example scope", "Additional details"),
      "proposal",
      quote,
    ),
    [],
  );
  assert.deepEqual(warnings(blocked(...works), "workOrder", quote), []);
});

test("BMS paragraphs, customer closing and totals have their own rules", () => {
  assert.deepEqual(errors(comments(service), "bms"), []);
  assert.deepEqual(
    errors(
      comments(service, service2, "Combined initial total: $14.35."),
      "bms",
    ),
    [],
  );
  assert.match(
    errors(
      comments(service, service2, "Combined initial total: $14.36."),
      "bms",
    ).join(" "),
    /match/,
  );
  assert.match(
    errors(comments(service, "Combined initial total: $12.34."), "bms").join(
      " ",
    ),
    /stacked/,
  );
  assert.match(
    errors(
      comments("Option 1 " + service, "Option 2 " + service2, "Total: $14.35."),
      "bms",
    ).join(" "),
    /stacked/,
  );
  assert.match(errors(comments(head), "bms").join(" "), /paragraphs/);
  assert.match(errors(comments(service, closing), "bms").join(" "), /contact/);
  assert.match(
    warnings(comments("WR: " + service), "bms").join(" "),
    /shorthand/,
  );
  assert.match(
    warnings(comments(service + " " + service), "bms").join(" "),
    /price once/,
  );
});

test("the work order title, tasks, and three distinct closeout actions stay separate", () => {
  assert.deepEqual(errors(blocked(...works), "workOrder"), []);
  assert.match(
    errors(
      blocked(...works).replace("WORK ORDER", "INTERNAL WORK ORDER"),
      "workOrder",
    ).join(" "),
    /first line/,
  );
  assert.match(
    errors(blocked(works[0], works[1], ...works.slice(1)), "workOrder").join(
      " ",
    ),
    /repeated/,
  );
  assert.match(
    errors(
      blocked(works[0], works[1], works[3], works[2], works[4]),
      "workOrder",
    ).join(" "),
    /checkout/,
  );
  assert.match(
    errors(blocked(...works, "• More"), "workOrder").join(" "),
    /checkout/,
  );
  assert.match(
    errors(blocked(works[0], ...works.slice(2)), "workOrder").join(" "),
    /sold/,
  );
  assert.deepEqual(
    errors(
      blocked(works[0], "• " + "x".repeat(80), ...works.slice(2)),
      "workOrder",
    ),
    [],
  );
});
