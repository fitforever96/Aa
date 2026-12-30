/**
 * Private material for a test on a public machine. The logs and files of a run can be read by anyone, so the two
 * Residential documents and everything Claude writes from them only travel encrypted:
 *
 *   node scripts/live/box.mjs keys DIR            makes a key pair for this run only; DIR/public.txt may be read by anyone
 *   node scripts/live/box.mjs open DIR FOLDER     waits for the parts sent to this run, opens them into FOLDER
 *   node scripts/live/box.mjs seal FOLDER TO OUT  encrypts a folder for the owner of the public key TO
 *
 * The private key stays in DIR on the test machine and is gone with it. Nothing of the content is ever printed.
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { unzipSync, zipSync } from "fflate";

const { subtle } = globalThis.crypto;
const RSA = { name: "RSA-OAEP", hash: "SHA-256" };
const b64 = (x) => Buffer.from(x).toString("base64");
const un = (s) => new Uint8Array(Buffer.from(s, "base64"));

export async function newKeys() {
  const k = await subtle.generateKey({ ...RSA, modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["encrypt", "decrypt"]);
  return { open: b64(await subtle.exportKey("spki", k.publicKey)), secret: b64(await subtle.exportKey("pkcs8", k.privateKey)) };
}
export async function encryptFor(open, bytes) {
  const to = await subtle.importKey("spki", un(open), RSA, false, ["encrypt"]);
  const raw = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  return JSON.stringify({ key: b64(await subtle.encrypt(RSA, to, raw)), iv: b64(iv), data: b64(await subtle.encrypt({ name: "AES-GCM", iv }, key, bytes)) });
}
export async function decryptWith(secret, sealed) {
  const { key, iv, data } = JSON.parse(sealed);
  const own = await subtle.importKey("pkcs8", un(secret), RSA, false, ["decrypt"]);
  const aes = await subtle.importKey("raw", await subtle.decrypt(RSA, own, un(key)), "AES-GCM", false, ["decrypt"]);
  return new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: un(iv) }, aes, un(data)));
}
const filesIn = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? filesIn(join(dir, n)) : [join(dir, n)]));
export const packFolder = (dir) => zipSync(Object.fromEntries(filesIn(dir).map((f) => [relative(dir, f), new Uint8Array(readFileSync(f))])), { level: 6 });

/** The parts arrive as files of other runs of this workflow, named after this one. */
async function receive() {
  const { GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run, GITHUB_TOKEN: token } = process.env;
  const api = async (path) => {
    const r = await fetch(path.startsWith("http") ? path : `https://api.github.com/repos/${repo}/${path}`, { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r;
  };
  const parts = [];
  let most = 1;
  for (const until = Date.now() + 8 * 60_000; parts.length < most; ) {
    if (Date.now() > until) throw new Error(`Only ${parts.length} of ${most} parts arrived.`);
    const { artifacts } = await (await api(`actions/artifacts?name=box-${run}-${parts.length + 1}`)).json();
    if (!artifacts.length) {
      await new Promise((r) => setTimeout(r, 4000));
      continue;
    }
    const zip = unzipSync(new Uint8Array(await (await api(artifacts[0].archive_download_url)).arrayBuffer()));
    const [head, ...rest] = Buffer.from(Object.values(zip)[0]).toString("utf8").split("\n");
    most = Number(head);
    parts.push(rest.join("\n"));
  }
  return parts.join("");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [what, a, b, c] = process.argv.slice(2);
  if (what === "keys") {
    mkdirSync(a, { recursive: true, mode: 0o700 });
    const k = await newKeys();
    writeFileSync(join(a, "secret.txt"), k.secret, { mode: 0o600 });
    writeFileSync(join(a, "public.txt"), k.open);
    console.log("One key pair, for this run only.");
  } else if (what === "open") {
    const files = unzipSync(await decryptWith(readFileSync(join(a, "secret.txt"), "utf8"), await receive()));
    mkdirSync(b, { recursive: true, mode: 0o700 });
    for (const [name, bytes] of Object.entries(files)) writeFileSync(join(b, basename(name)), bytes, { mode: 0o600 });
    console.log("The private material arrived and could be opened.");
  } else if (what === "seal") {
    writeFileSync(c, await encryptFor(b, packFolder(a)));
    console.log("The report is encrypted. Only the person who asked for this run can read it.");
  } else throw new Error("keys, open or seal");
}
