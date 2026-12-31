"use client";

import "./group.css";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { FIELD_TOOLS, fieldHref, viewOf } from "./tools";

/** The three tools in the computer's side menu. The open one is marked by the page's address. */
export function FieldGroup({ here }: { here: boolean }) {
  return (
    <nav aria-label="Field Intelligence" className="field-group">
      <h2 className="psx-label">Field Intelligence</h2>
      <Suspense>
        <Links here={here} />
      </Suspense>
    </nav>
  );
}

function Links({ here }: { here: boolean }) {
  // Outside a page, as in a drawing of the menu alone, there is no address to read.
  const params = useSearchParams() as URLSearchParams | null;
  const open = here ? viewOf(params?.get("view") ?? null) : null;
  return FIELD_TOOLS.map((t) => (
    <Link key={t.view} href={fieldHref(t.view)} className="psx-nav" aria-current={open === t.view ? "page" : undefined}>
      <t.icon size={18} strokeWidth={1.8} aria-hidden /> {t.label}
    </Link>
  ));
}
