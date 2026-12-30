// Encrypts the two private Word files of Residential for the app: CODE=... npx tsx scripts/residential-pack.ts <folder with both .docx> <out.json>
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decryptPack, encryptPack } from "../src/lib/privatePack";
import type { Packed } from "../src/lib/residential/documents";

const [from, to] = process.argv.slice(2);
const code = process.env.CODE;
if (!from || !to || !code) throw new Error("usage: CODE=... residential-pack.ts <folder> <out.json>");
const names = readdirSync(from).filter((n) => /\.docx$/i.test(n));
if (names.length !== 2) throw new Error("The folder has to hold exactly the two original Word files.");
const files = names.map((name) => ({ name, data: readFileSync(join(from, name)).toString("base64") }));
const pack = await encryptPack(JSON.stringify({ format: "residential-documents", files } satisfies Packed), code);
const back = (await decryptPack(pack, code)) as Packed;
if (JSON.stringify(back.files) !== JSON.stringify(files)) throw new Error("The encrypted file doesn't open again.");
writeFileSync(to, JSON.stringify(pack));
console.log("encrypted", files.length, "files,", pack.ciphertext.length, "characters");
