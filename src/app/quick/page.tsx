"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** The old quick-build screen. Chat does the same job now, so saved links open it. */
export default function QuickPage() {
  const router = useRouter();
  useEffect(() => router.replace("/compose"), [router]);
  return null;
}
