import { unzipSync } from "fflate";

// Pin the actual uploads, independent of their filenames. The second pair of
// digests comes from an independent python-docx walk of both originals.
const pins = {
  master: {
    file: "7e2157aaa4a4ff8acaf6cbd6380e3afeb0c0262ebccf45db4dd4030648a09244",
    text: "8d28fc45a815ab63c09b25001c25f236b36b92cea19938c02eff534bcc5bb0f9",
  },
  builder: {
    file: "56f490794d5008f7fc9cd777ff3238a211d131b751f167bb21f1c57973f315d2",
    text: "595ee0a73fdcd3ad6ecfe57aeaad137d270ec12b3cb3636c5b3a06b7dd904ed4",
  },
} as const;

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const parts = new Set([
  "word/document.xml",
  "word/header1.xml",
  "word/footer1.xml",
]);

async function sha256(data: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

function children(parent: Element): Element[] {
  return Array.from(parent.childNodes)
    .filter((n): n is Element => n.nodeType === 1)
    .filter((el) => el.namespaceURI === word);
}

// These two exact files use literal Word text runs (including the bullets).
// The only field is a page counter in each footer. Keep its instruction
// separate from the rules instead of inventing a rendered page number.
function paragraph(p: Element): string {
  return Array.from(p.getElementsByTagNameNS(word, "*"))
    .map((node) => {
      switch (node.localName) {
        case "t":
          return node.textContent ?? "";
        case "fldSimple":
          return "{ " + node.getAttributeNS(word, "instr") + " }";
        case "tab":
          return "\t";
        case "br":
        case "cr":
          return "\n";
        default:
          return "";
      }
    })
    .join("");
}

function lines(container: Element): string {
  const output: string[] = [];
  for (const block of children(container)) {
    if (block.localName === "p") output.push(paragraph(block));
    if (block.localName === "tbl") {
      for (const row of children(block).filter((el) => el.localName === "tr")) {
        // One row per line, columns separated by a tab. Preserve empty cells.
        output.push(
          children(row)
            .filter((el) => el.localName === "tc")
            .map(lines)
            .join("\t"),
        );
      }
    }
  }
  return output.join("\n");
}

async function extract(bytes: ArrayBuffer, expected: string): Promise<string> {
  const zip = unzipSync(new Uint8Array(bytes), {
    filter: (entry) => parts.has(entry.name),
  });
  const read = (name: string, tag: string): string => {
    const xml = new TextDecoder("utf-8", { fatal: true }).decode(
      zip["word/" + name + ".xml"],
    );
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const section = doc.getElementsByTagNameNS(word, tag).item(0);
    if (!section || doc.getElementsByTagName("parsererror").length) {
      throw new Error("Cannot read a required Word document section.");
    }
    return lines(section);
  };
  const text = [
    "[Header]",
    read("header1", "hdr"),
    "[Body]",
    read("document", "body"),
    "[Footer]",
    read("footer1", "ftr"),
  ].join("\n");
  if ((await sha256(new TextEncoder().encode(text).buffer)) !== expected) {
    throw new Error(
      "Document text verification failed. Neither source was loaded.",
    );
  }
  return text;
}

/** Purely local, all-or-nothing validation. No upload, storage or filename routing. */
export async function loadPair(
  files: File[],
): Promise<{ master: string; builder: string }> {
  if (files.length !== 2)
    throw new Error(
      "Select exactly two files, the original Master and Builder.",
    );
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      "Source verification needs a secure browser context. Use HTTPS or localhost.",
    );
  }
  if (files.some((f) => f.size > 1024 * 1024)) {
    throw new Error(
      "This selection contains a file larger than either original. Choose the original pair.",
    );
  }
  const data = await Promise.all(files.map((f) => f.arrayBuffer()));
  const hashes = await Promise.all(data.map(sha256));
  if (hashes[0] === hashes[1])
    throw new Error("Duplicate file. Select one Master and one Builder.");
  const m = hashes.indexOf(pins.master.file);
  const b = hashes.indexOf(pins.builder.file);
  if (m === -1 || b === -1) {
    throw new Error(
      "These files do not match the original pair. Choose both unedited Word documents.",
    );
  }
  // Both files have passed verification before either ZIP is opened.
  const [master, builder] = await Promise.all([
    extract(data[m], pins.master.text),
    extract(data[b], pins.builder.text),
  ]);
  return { master, builder };
}
