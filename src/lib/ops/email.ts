import type { Proposal } from "../types";
import { openQuestions, settledQuestions, settledText, type Kickoff, type KickoffList } from "./kickoff";
import { commercialKey, hashOf } from "../quote/key";
import { handoffState, type HandoffState } from "./store";
import { mapsOf } from "../maps/read";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** What an edited email was written for: the deal, where it stands, the answers so far, and the maps. */
export const emailKey = (p: Proposal) => hashOf([commercialKey(p), handoffState(p), p.handoff?.answers ?? {}, p.handoff?.extra ?? [], ...mapsOf(p).map((m) => [m.id, m.savedAt, m.leftOut])]);

/** Plain text for the branch, ready to edit and paste. It is never sent by the app. */
export function kickoffEmail(p: Proposal, k: Kickoff, state: HandoffState, changes: string[] = []): { subject: string; body: string } {
  const list = (l: Pick<KickoffList, "items" | "steps">) => l.items.map((x, i) => `${l.steps ? `${i + 1}.` : "-"} ${x}`).join("\n");
  const block = (title: string, l: Pick<KickoffList, "items" | "steps">) => (l.items.length ? `${title}\n${list(l)}` : "");
  const intro =
    state === "preview"
      ? `This is a preview for ${k.customer}. The customer has not accepted it yet, so please don't schedule anything.`
      : state === "amended"
        ? `${k.customer} has a change to the sold agreement. This is version ${k.version}. Version ${p.sold!.version} was sold on ${day(p.sold!.at)}.`
        : `${k.customer} is sold. This is version ${k.version} of the agreement, ${k.version === p.sold!.version ? `sold on ${day(p.sold!.at)}` : `an amendment to version ${p.sold!.version}, sold on ${day(p.sold!.at)}`}.`;
  const sites = k.sites.map((s) => {
    const head = [s.name, s.address].filter(Boolean).join(", ");
    const services = s.services.map((x) => [s.services.length > 1 ? `${x.name.toUpperCase()} (${x.timing})` : "", ...x.lists.map((l) => block(l.title, l))].filter(Boolean).join("\n\n"));
    return [`${head}`, ...services, ...s.lists.map((l) => block(l.title, l))].filter(Boolean).join("\n\n");
  });
  const settled = settledQuestions(k);
  const from = p.document.preparedBy.find((x) => x.name);
  return {
    subject: `${state === "preview" ? "Preview, not sold" : state === "amended" || (p.sold && k.version !== p.sold.version) ? "Amendment" : "Kickoff"}: ${k.where} (${k.work})`,
    body: [
      "Hi team,",
      intro,
      block("What changed in the work", { items: changes }),
      ...sites,
      block("Still open", { items: openQuestions(k).map((q) => q.text) }),
      block("Settled", { items: settled.map(settledText) }),
      block("People", { items: k.people.map((x) => `${x.role}: ${x.who}`) }),
      from ? `Thank you,\n${from.name}` : "Thank you",
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}
