import { db, type StudioDB } from "../db";
import { FieldProblem, type ShelfAsk } from "./host";
import { plain, shelfKey } from "./shelves";

const FULL = "This is too much to keep on this device. Remove a few entries and try again.";
const NO_ROOM = "This device couldn’t store it. Free some space and try again.";

/** Reads or replaces one shelf. Nothing or null clears it. */
export async function shelf(x: ShelfAsk, d: StudioDB = db()): Promise<{ value: unknown } | { ok: true }> {
  const key = shelfKey(x.key);
  if (x.op === "get") return { value: (await d.meta.get(key))?.value ?? null };
  if (x.value == null) await d.meta.delete(key);
  else {
    const value = plain(x.value);
    if (value === undefined) throw new FieldProblem(FULL);
    await d.meta.put({ key, value }).catch(() => {
      throw new FieldProblem(NO_ROOM);
    });
  }
  return { ok: true };
}
