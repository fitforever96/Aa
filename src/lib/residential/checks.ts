// This view compares literal text only. It never supplies or rewrites agent answers.
export const caseSteps = [
  {
    name: "Original quote",
    action: "Build the proposal",
    hint: "Start a fresh conversation with these fictional findings.",
    text: "NEW. California residential proposal. Inspector verified weathered wood at the rear porch. WR only. Approved scope is accessible wood repairs at the rear porch, priming and painting new lumber. Approved customer price $3,200. Internal vendor reference DEMO-17.",
  },
  {
    name: "Revised quote",
    action: "Add an access door",
    hint: "Keep the same conversation. Include the new door at the agreed price.",
    text: "KEEP ALL—CHANGE ONLY. The approved WR scope now also includes installing a new crawlspace access door. Keep the approved price unchanged.",
  },
  {
    name: "Work order",
    action: "Hand off to the crew",
    hint: "Use the revised scope the homeowner accepted.",
    text: "WORK ORDER. The homeowner accepted the revised WR scope. Prepare the technician work order for that sold scope only.",
  },
];
export type Delta = { mode: "added" | "removed"; text: string };
// Compare line order, retaining duplicate lines. CRLF is normalized only in this analysis.
export function compare(left: string, right: string): Delta[] {
  const lines = (v: string) => v.split(/\r?\n/);
  const a = lines(left),
    b = lines(right);
  if (a.length > 500 || b.length > 500 || left.length + right.length > 80000)
    throw Error("Compare shorter excerpts.");
  const result: Delta[] = [];
  const grid = Array.from(
    { length: a.length + 1 },
    () => new Uint16Array(b.length + 1),
  );
  for (let i = a.length - 1; i >= 0; --i)
    for (let j = b.length - 1; j >= 0; --j)
      grid[i][j] =
        a[i] === b[j]
          ? grid[i + 1][j + 1] + 1
          : Math.max(grid[i + 1][j], grid[i][j + 1]);
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (
      i < a.length &&
      (j === b.length || grid[i + 1][j] >= grid[i][j + 1])
    )
      result.push({ mode: "removed", text: a[i++] });
    else result.push({ mode: "added", text: b[j++] });
  }
  return result;
}
export const amounts = (raw: string) =>
  raw.match(/\$\s*\d[\d,]*(?:\.\d+)?(?!\d)/g) ?? [];
export function singleBlock(raw: string): boolean {
  const s = raw.split(/\r?\n/);
  return (
    s.length > 2 &&
    s[0] === "```" &&
    s.at(-1) === "```" &&
    !s.slice(1, -1).some((v) => v.includes("```")) &&
    !!s.slice(1, -1).join("").trim()
  );
}
export function termLines(text: string, needle: string) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.toLowerCase().includes(needle.trim().toLowerCase()));
}
