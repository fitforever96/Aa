import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DOMParser } from "@xmldom/xmldom";
import { build } from "esbuild";

// Exercise the actual browser bundle without generating any files on disk.
const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../../src/lib/residential/sources.ts", import.meta.url))],
  bundle: true,
  platform: "browser",
  target: "es2022",
  format: "esm",
  write: false,
});
const { loadPair } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

let parses = 0;
globalThis.DOMParser = class extends DOMParser {
  parseFromString(...args) {
    parses++;
    return super.parseFromString(...args);
  }
};
globalThis.fetch = () => {
  throw new Error("Network access is forbidden for source verification");
};

test("rejects incomplete, extra, duplicate and unrecognized files before XML parsing", async () => {
  const first = new File(["first"], "anything.docx");
  const second = new File(["second"], "anything.docx");
  const start = parses;
  for (const selection of [[], [first], [first, second, second]]) {
    await assert.rejects(loadPair(selection), /exactly two/i);
  }
  await assert.rejects(
    loadPair([first, new File([first], "renamed.docx")]),
    /duplicate/i,
  );
  await assert.rejects(loadPair([first, second]), /do not match/i);
  assert.equal(parses, start);
});

const optional = {
  skip: process.env.BASE_DIR
    ? false
    : "Set BASE_DIR to the private DOCX pair directory",
};
async function fixtures() {
  const entries = await readdir(process.env.BASE_DIR, { withFileTypes: true });
  const docs = entries.filter(
    (entry) => entry.isFile() && /\.docx$/i.test(entry.name),
  );
  assert.equal(
    docs.length,
    2,
    "Use a folder with only the two original DOCX files",
  );
  return Promise.all(
    docs.map(
      async (item) =>
        new File(
          [await readFile(join(process.env.BASE_DIR, item.name))],
          "same-name.docx",
        ),
    ),
  );
}

test(
  "checks the whole pair before parsing either original",
  optional,
  async () => {
    const pair = await fixtures();
    const start = parses;
    for (const [valid, other] of [pair, [...pair].reverse()]) {
      const bytes = new Uint8Array(await other.arrayBuffer());
      bytes[bytes.length - 1] ^= 1;
      await assert.rejects(
        loadPair([valid, new File([bytes], other.name)]),
        /do not match/i,
      );
      await assert.rejects(loadPair([valid, valid]), /duplicate/i);
    }
    assert.equal(parses, start);
  },
);

test(
  "preserves every character, table position, cell, blank and footer field in either order",
  optional,
  async () => {
    const files = await fixtures();
    const digest = (text) => createHash("sha256").update(text).digest("hex");
    for (const order of [files, [...files].reverse()]) {
      const { master, builder } = await loadPair(order);
      // Independent python-docx extraction fingerprints. Never print private text on failure.
      assert.equal(
        digest(master),
        "8d28fc45a815ab63c09b25001c25f236b36b92cea19938c02eff534bcc5bb0f9",
      );
      assert.equal(
        digest(builder),
        "595ee0a73fdcd3ad6ecfe57aeaad137d270ec12b3cb3636c5b3a06b7dd904ed4",
      );
      for (const text of [master, builder]) {
        assert.ok(text.startsWith("[Header]\n") && text.endsWith("{ PAGE }"));
      }
      const body = (text) =>
        text.split("\n[Body]\n")[1].split("\n[Footer]\n")[0].split("\n");
      const m = body(master),
        b = body(builder);
      assert.equal(m.length, 318);
      assert.equal(b.length, 377);
      assert.equal(m.filter((line) => line.includes("\t")).length, 21);
      assert.ok(
        m.slice(260, 281).every((line) => line.split("\t").length === 5),
      );
      assert.deepEqual(
        b.flatMap((line, i) => (line === "" ? [i] : [])),
        [354, 356, 358, 360],
      );
    }
  },
);

test(
  "fails closed if XML parsing changes even one character",
  optional,
  async () => {
    const files = await fixtures();
    const original = globalThis.DOMParser;
    try {
      globalThis.DOMParser = class extends DOMParser {
        parseFromString(...args) {
          const doc = super.parseFromString(...args);
          doc.getElementsByTagNameNS("*", "t").item(0).textContent += " ";
          return doc;
        }
      };
      await assert.rejects(loadPair(files), /text verification failed/i);
    } finally {
      globalThis.DOMParser = original;
    }
  },
);
