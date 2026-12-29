import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";

/** One row of a list of next steps: what it opens, and where that stands. */
export function ActionRow({ icon: Icon, label, state, disabled, onClick, href }: { icon: LucideIcon; label: string; state?: ReactNode; disabled?: boolean } & ({ onClick: () => void; href?: undefined } | { href: string; onClick?: undefined })) {
  const cls = "flex min-h-[48px] w-full items-center gap-3 px-4 py-3 text-left text-[14px] font-semibold hover:bg-surface2/60 disabled:opacity-50";
  const inside = (
    <>
      <Icon size={17} className="shrink-0 text-ink3" /> <span className="min-w-0 flex-1">{label}</span>
      {state} <ChevronRight size={16} className="shrink-0 text-ink3" />
    </>
  );
  return href ? (
    <Link href={href} className={cls}>
      {inside}
    </Link>
  ) : (
    <button className={cls} disabled={disabled} onClick={onClick}>
      {inside}
    </button>
  );
}
