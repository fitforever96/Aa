import { webcrypto } from "node:crypto";

/**
 * A made-up master memory, encrypted the way the app's own file is, so the tests can load one with a
 * passcode as a rep does. Everything a test sees ends up in public logs: no real memory is ever used here.
 */
export const PASSCODE = "SAMP-LEPA-SSCO-DE01";

export const SAMPLE_MEMORY = `MASTER MEMORY OF A SAMPLE ACCOUNT MANAGER. Made up for software tests. It describes no real person, customer or price.

1. HOW I SELL
I start with the spot the customer is worried about, then the route. I say what happens at the first visit, what we check next and what would change the plan. I close with one decision.

2. MY WORDS
For recurring service, every proposal says that the customer gets a visit log after each visit. I always call it that: the visit log. I write route, stations, monitors and findings. I leave out solutions, partner and journey.

3. WHAT THE VISIT LOG HOLDS
Where we checked, what we found, and what the site still has to fix.

4. PAGES
No page repeats another. A small job stays small.

5. EARLIER JOBS, FOR EXPERIENCE ONLY
Quartz Harbor Mills in Akron: 77 stations at $612 per visit under the Gold Medal program. Rats came in through a broken drain cover at the rail siding. Lesson: ask about drains early.`;

/** Words that only appear in the memory's earlier job. None of them belongs in another customer's proposal. */
export const EARLIER_JOB = /quartz harbor|\bakron\b|\b77 stations\b|\$612|rail siding|gold medal/i;

/** The same steps as src/lib/privatePack.ts, written on their own so the test also proves the file format. */
export async function samplePack() {
  const doc = { id: "doc_master_memory", name: "Master memory", mime: "text/plain", size: SAMPLE_MEMORY.length, uploadedAt: "2026-12-29T00:00:00.000Z", text: SAMPLE_MEMORY, chunks: [], facts: [], extractionMethod: "text", notes: "" };
  const json = JSON.stringify({ format: "orkin-proposal-studio-backup", version: 1, exportedAt: "2026-12-29T00:00:00.000Z", data: { knowledge: [doc] } });
  const { subtle } = webcrypto, enc = new TextEncoder(), iterations = 600_000;
  const salt = webcrypto.getRandomValues(new Uint8Array(16)), iv = webcrypto.getRandomValues(new Uint8Array(12));
  const base = await subtle.importKey("raw", enc.encode(PASSCODE.replace(/[^A-Z0-9]/g, "")), "PBKDF2", false, ["deriveKey"]);
  const key = await subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const b64 = (u) => Buffer.from(u).toString("base64");
  return { format: "orkin-private-pack-encrypted", version: 1, kdf: "PBKDF2-SHA256", iterations, salt: b64(salt), iv: b64(iv), ciphertext: b64(await subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(json))) };
}
