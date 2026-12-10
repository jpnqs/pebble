/** Server entry for /people: static header, the directory streamed inside <Suspense>. */
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { getUserContext } from "@/server/context";
import { PeopleDirectory } from "../components/people-directory";
import { listPeopleWithCounts } from "../queries";

export async function PeoplePage() {
  const t = await getTranslations("people.directory");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Suspense fallback={<DirectorySkeleton />}>
        <PeopleData />
      </Suspense>
    </>
  );
}

async function PeopleData() {
  const ctx = await getUserContext();
  const people = await listPeopleWithCounts(ctx);
  return <PeopleDirectory people={people} today={ctx.today} />;
}

function DirectorySkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <Skeleton className="h-10 w-full rounded-xl" />
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex min-h-14 items-center gap-3 px-2">
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-3.5 w-40 rounded-full" />
        </div>
      ))}
    </div>
  );
}
