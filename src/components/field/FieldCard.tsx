import Link from "next/link";
import { Telescope } from "lucide-react";
import { FIELD_TOOLS, fieldHref } from "./tools";

/** The three tools on the home page of a phone and a tablet, where the side menu doesn't have them. */
export function FieldCard() {
  return (
    <section aria-label="Field Intelligence" className="card col-span-3 overflow-hidden">
      <div className="flex items-center gap-3.5 px-3.5 pb-3 pt-3.5">
        <Telescope size={22} className="shrink-0 text-red" aria-hidden />
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold leading-tight">Field Intelligence</h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-ink3">Who to visit, what to ask, and open bids</p>
        </div>
      </div>
      <div className="grid grid-cols-3 border-t hairline">
        {FIELD_TOOLS.map((t) => (
          <Link key={t.view} href={fieldHref(t.view)} className="row-press flex flex-col items-center gap-2 border-l hairline px-1.5 pb-2.5 pt-3.5 text-center first:border-l-0 hover:bg-surface2/60">
            <t.icon size={20} strokeWidth={1.8} className="shrink-0 text-ink2" aria-hidden />
            {/* Room for two lines in each, so the three signs stand at the same height. */}
            <span className="flex min-h-[32px] items-center text-[12.5px] font-semibold leading-[16px]">{t.label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
