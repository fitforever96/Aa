"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Radar } from "lucide-react";
import { FieldWorkspace } from "@/components/field/FieldWorkspace";
import { placeIn } from "@/components/field/tools";
import { EmptyState, Page, PageHeader } from "@/components/ui";
import { fieldOn } from "@/lib/field/on";

export default function FieldPage() {
  return <Suspense>{fieldOn() ? <Field /> : <Off />}</Suspense>;
}

function Field() {
  return <FieldWorkspace {...placeIn(useSearchParams())} />;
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
