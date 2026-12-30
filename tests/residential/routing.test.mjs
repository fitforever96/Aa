import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classify,
  isFresh,
  bareNew,
  intakeText,
  isIntake,
  allowsSeparate,
} from "../../src/lib/residential/routing.ts";

test("NEW separates job intake from changes to the existing job", () => {
  for (const t of [
    "New",
    "NEW!",
    "New.",
    "BMS NEW",
    "NEW WORK ORDER",
    "WORK ORDER: NEW.",
  ]) {
    assert.equal(isFresh(t), true, t);
    assert.equal(bareNew(t), true, t);
  }
  for (const t of [
    "New price $650",
    "New WR price $400",
    "New crawlspace access door",
    "New access door",
    "New approved price is $450",
    "New lumber included",
    "New $220",
    "BMS New price only",
    "What does NEW mean?",
    "Renew this plan",
  ]) {
    assert.equal(isFresh(t), false, t);
    assert.equal(bareNew(t), false, t);
  }
  for (const t of [
    "NEW. WR $420",
    "NEW WR $420",
    "BMS new. WR $420",
    "New: WORK ORDER: WR $420",
    "NEW—WR $420",
  ]) {
    assert.equal(isFresh(t), true, t);
    assert.equal(bareNew(t), false, t);
    assert.equal(intakeText(t), "WR $420", t);
  }
});

test("Requests and questions select independent output layouts", () => {
  const cases = {
    general: [
      "What is BMS?",
      "What must a work order include?",
      "How does RAC work?",
      "Do we need a work order?",
      "Explain a quote",
      "Which proposal is cheaper?",
      "How many forms are there?",
      "Release files",
    ],
    workOrder: [
      "WORK ORDER NEW",
      "NEW WORK ORDER",
      "New. WR. Prepare a work order.",
      "Can you write a work order?",
    ],
    bms: [
      "BMS NEW",
      "NEW BMS",
      "Boss Mobile General Comments",
      "Could you prepare the BMS?",
    ],
    forms: [
      "FORMS",
      "What forms are required for this job?",
      "Which agreements do I use?",
      "List forms, work order, graph and routing",
      "Can you prepare the forms?",
    ],
    proposal: [
      "FCB",
      "CB)",
      "CB",
      "Code Block",
      "codeblock",
      "RAC12",
      "RAC24",
      "RAC36",
      "RAC48",
      "RAC60",
      "UNLOCK",
      "LOCK SCOPE",
      "VENDOR: test",
      "FINAL",
      "KEEP ALL—CHANGE ONLY",
      "EX/SAN",
      "New price $3200",
      "Remove the door",
      "Whatnot house, WR",
      "Show current proposal",
    ],
  };
  for (const [kind, list] of Object.entries(cases))
    for (const t of list) assert.equal(classify(t, "forms"), kind, t);
});

test("bare NEW can only reuse substantive intake", () => {
  for (const t of [
    "NEW. Blue house, WR.",
    "WR $3,200",
    "EX/OT",
    "FUME, DDT",
    "WR",
    "ex/ot 1200",
    "wr",
    "Inspected attic and found rodent droppings.",
    "Customer reports wings by garage",
    "BMS NEW. WR customer price $800",
    "120 LF",
  ])
    assert.equal(isIntake(t), true, t);
  for (const t of [
    "Thanks",
    "Okay",
    "New WR price $130",
    "New",
    "LOCK PRICE",
    "VENDOR: Bob",
    "Keep all, change wording only",
    "Please add a crawlspace access door",
    "New price is $1,000",
    "New crawlspace access door",
    "RAC36",
    "What is WR?",
    "FORMS",
    "RESEND",
    "WORK ORDER",
    "FCB",
    "Revise the attic work",
    "Change EX to EX/OT",
    "Print the current proposal",
  ])
    assert.equal(isIntake(t), false, t);
});

test("multiple blocks require an explicit request for separate proposals", () => {
  for (const t of [
    "Make two proposals",
    "Write separate quotes for each home",
    "Give me one proposal per property",
    "Create 3 estimates",
    "Send their proposals separately",
  ])
    assert.equal(allowsSeparate(t), true, t);
  for (const t of [
    "EX, AR",
    "Two separate options",
    "Use two separate templates in the proposal",
    "Do not make separate proposals",
    "One quote with three services",
    "Do not split into two proposals",
  ])
    assert.equal(allowsSeparate(t), false, t);
});
