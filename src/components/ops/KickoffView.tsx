import clsx from "clsx";
import { Square } from "lucide-react";
import { Card } from "@/components/ui";
import type { Kickoff, KickoffList, KickoffSite } from "@/lib/ops/kickoff";

function List({ l, wide }: { l: Pick<KickoffList, "title" | "items" | "steps">; wide?: boolean }) {
  return (
    <div className={clsx("min-w-0", wide && "sm:col-span-2")}>
      <h4 className="hud-mono text-[10px] uppercase text-red">{l.title}</h4>
      <ul className="mt-1.5 space-y-1.5 text-[13.5px] leading-snug text-ink">
        {l.items.map((x, i) => (
          <li key={i} className="flex gap-2">
            {l.steps ? <Square size={13} className="mt-[2.5px] shrink-0 text-ink3" aria-hidden /> : <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-red" aria-hidden />}
            <span className="min-w-0">{x}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const WIDE: KickoffList["key"][] = ["sold", "first", "start", "maps", "exclusions", "customer"];
const Lists = ({ lists }: { lists: KickoffList[] }) => (
  <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
    {lists.map((l) => (
      <List key={l.key} l={l} wide={WIDE.includes(l.key)} />
    ))}
  </div>
);

function Site({ s, n, of }: { s: KickoffSite; n: number; of: number }) {
  return (
    <Card as="section">
      <h3 className="text-[17px] font-semibold leading-snug">{s.name}</h3>
      <p className="mt-0.5 text-[13px] text-ink3">{[s.address || "No address in the quote", of > 1 && `Site ${n} of ${of}`].filter(Boolean).join(" · ")}</p>
      <div className="mt-4 space-y-5">
        {s.services.map((x) => (
          <div key={x.id}>
            {s.services.length > 1 && (
              <div className="mb-3 border-b hairline pb-2">
                <h4 className="text-[14.5px] font-semibold">{x.name}</h4>
                <p className="text-[12.5px] text-ink3">{x.timing}</p>
              </div>
            )}
            <Lists lists={x.lists} />
          </div>
        ))}
        {s.lists.length > 0 && <Lists lists={s.lists} />}
      </div>
    </Card>
  );
}

/** The kickoff sheet on screen, site by site, with the same words as the printed one. */
export function KickoffView({ k }: { k: Kickoff }) {
  return (
    <div className="space-y-4" data-testid="kickoff">
      {k.sites.map((s, i) => (
        <Site key={s.id} s={s} n={i + 1} of={k.sites.length} />
      ))}
      <Card>
        <List l={{ title: "People", items: k.people.length ? k.people.map((p) => `${p.role}: ${p.who}`) : ["Nobody is named yet."] }} />
      </Card>
    </div>
  );
}
