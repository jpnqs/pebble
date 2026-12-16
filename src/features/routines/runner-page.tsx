import { notFound } from "next/navigation";
import { getUserContext } from "@/server/context";
import { RETURN_SECTIONS } from "./lib/href";
import { getRunnerData } from "./queries";
import { RoutineRunner } from "./runner/runner";

const RETURN_TO: Record<string, string> = Object.fromEntries(RETURN_SECTIONS.map((s) => [s, `/${s}`]));

/** Server entry of the routine runner (focus route). Reads params and the session: render inside <Suspense>. */
export async function RunnerPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ key }, query, ctx] = await Promise.all([params, searchParams, getUserContext()]);
  const data = await getRunnerData(ctx, key);
  if (!data) notFound();
  const from = typeof query.from === "string" ? query.from : "";
  return <RoutineRunner key={key} data={data} returnTo={RETURN_TO[from] ?? "/today"} />;
}

export function RunnerSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6">
      <div className="h-1.5 w-24 animate-pulse rounded-full bg-muted" />
      <div className="h-9 w-72 max-w-full animate-pulse rounded-2xl bg-muted" />
      <div className="h-5 w-56 max-w-full animate-pulse rounded-xl bg-muted/70" />
    </div>
  );
}
