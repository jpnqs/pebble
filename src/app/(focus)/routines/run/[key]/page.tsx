import type { Metadata } from "next";
import { Suspense } from "react";
import { RunnerPage, RunnerSkeleton } from "@/features/routines/runner-page";

export const metadata: Metadata = { title: "Routine" };

export default function Page({ params, searchParams }: PageProps<"/routines/run/[key]">) {
  return (
    <Suspense fallback={<RunnerSkeleton />}>
      <RunnerPage params={params} searchParams={searchParams} />
    </Suspense>
  );
}
