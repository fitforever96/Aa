"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Radar } from "lucide-react";
import { FieldWorkspace } from "@/components/field/FieldWorkspace";
import { viewOf } from "@/components/field/tools";
import { EmptyState, Page, PageHeader } from "@/components/ui";
import { fieldOn } from "@/lib/field/on";

export default function FieldPage() {
  return <Suspense>{fieldOn() ? <Field /> : <Off />}</Suspense>;
}

function Field() {
  const params = useSearchParams();
  const view = viewOf(params.get("view"));
  return <FieldWorkspace view={view} address={view === "site" ? (params.get("address") ?? "").trim().slice(0, 240) : ""} />;
}

/** An old link while the feature is switched off. */
function Off() {
  return (
    <>
      <PageHeader title="Field Intelligence" back="/" />
      <Page>
        <EmptyState icon={<Radar size={26} />} title="Field Intelligence is switched off" body="What you saved stays on this device." />
      </Page>
    </>
  );
}
