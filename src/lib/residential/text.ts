import type { Kind } from "./engine.ts";

export const KIND_NAME: Record<Kind, string> = { proposal: "Proposal", bms: "BMS comments", workOrder: "Work order", forms: "Forms", general: "Answer" };

/** The documents in a reply, without the fence lines around them. A reply without a fence is one piece of plain text. */
export function piecesOf(raw: string): { document: boolean; text: string }[] {
  const out: { document: boolean; text: string }[] = [];
  let open = false, lines: string[] = [];
  const close = () => {
    const text = lines.join("\n").replace(/^\n+|\s+$/g, "");
    if (text) out.push({ document: open, text });
    lines = [];
  };
  for (const line of raw.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      close();
      open = !open;
    } else lines.push(line);
  }
  close();
  return out;
}
