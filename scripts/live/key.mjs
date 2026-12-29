/** The secret with the test key of each AI, and what its key looks like. */
const KEYS = { claude: ["PROPOSAL_STUDIO_TEST_KEY", /sk-ant-[\w-]{20,}/, "Claude"], openai: ["PROPOSAL_STUDIO_OPENAI_KEY", /sk-(?!ant-)[\w-]{20,}/, "OpenAI"] };

/**
 * The test key for one AI. A key only ever goes to the company it belongs to. Pasted with a space,
 * a line break or a label around it, it is still the key. `why` never contains any part of what is stored.
 */
export function testKey(ai) {
  const [secret, form, name] = KEYS[ai];
  const stored = process.env[secret] ?? "";
  const key = stored.match(form)?.[0] ?? "";
  const holds = /sk-ant-/.test(stored) ? "a Claude key" : /sk-/.test(stored) ? "a key that is too short or not from Claude" : "something that is not a key";
  return { key, why: key ? "" : `${stored.trim() ? `The secret ${secret} holds ${holds}, not a key from ${name}` : `The secret ${secret} is not set`}. Nothing was sent, and nothing was tested with ${name}.` };
}
