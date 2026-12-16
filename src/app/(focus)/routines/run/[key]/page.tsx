import { pageTitle } from "@/lib/page-title";
import { Suspense } from "react";
import { RunnerPage, RunnerSkeleton } from "@/features/routines/runner-page";

export const generateMetadata = () => pageTitle("routine");

export default function Page({ params, searchParams }: PageProps<"/routines/run/[key]">) {
  return (
    <Suspense fallback={<RunnerSkeleton />}>
      <RunnerPage params={params} searchParams={searchParams} />
    </Suspense>
  );
}
