/** Server entry for /connect/[token]: someone's invite link, to accept (or not). */
import { Link2Off, UserCheck } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { ViewSkeleton } from "@/features/tasks";
import { listPeopleOptions } from "@/features/people/actions";
import { PersonAvatar } from "@/features/people/components/person-avatar";
import { connectionBetween, inviteByToken, inviteTask } from "@/server/connections/queries";
import { getUserContext } from "@/server/context";
import { AcceptForm } from "../components/accept-form";
import { checkInvite } from "../lib/rules";

export async function AcceptPage({ params }: { params: Promise<{ token: string }> }) {
  const t = await getTranslations("connections.accept");
  return (
    <>
      <PageHeader title={t("title")} />
      <Suspense fallback={<ViewSkeleton rows={3} />}>
        {params.then(({ token }) => (
          <AcceptData token={token} />
        ))}
      </Suspense>
    </>
  );
}

async function AcceptData({ token }: { token: string }) {
  const t = await getTranslations("connections.accept");
  const ctx = await getUserContext();
  const found = token.length >= 10 && token.length <= 100 ? await inviteByToken(token) : null;
  // Already connected (also when I'm the one who used this link): say so before anything else.
  const already = found && found.invite.userId !== ctx.userId ? await connectionBetween(ctx.userId, found.invite.userId) : null;
  if (already) {
    return (
      <div className="space-y-4">
        <EmptyState icon={UserCheck}>{t("already", { name: already.name })}</EmptyState>
        <div className="flex justify-center gap-2">
          <Button asChild>
            <Link href={already.personId ? `/people/${already.personId}` : "/settings#connections"}>{t("openPerson", { name: already.name })}</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/today">{t("back")}</Link>
          </Button>
        </div>
      </div>
    );
  }
  const state = found ? checkInvite(found.invite, ctx.userId, new Date()) : "notFound";
  if (!found || state !== "ok") {
    return (
      <div className="space-y-4">
        <EmptyState icon={Link2Off}>{t(state === "ok" ? "invalid" : state)}</EmptyState>
        <div className="text-center">
          <Button asChild variant="outline">
            <Link href="/today">{t("back")}</Link>
          </Button>
        </div>
      </div>
    );
  }
  const [{ people }, firstTask] = await Promise.all([listPeopleOptions(), inviteTask(found.invite.userId, found.invite.taskId)]);
  const match = people.find((p) => p.name.toLowerCase() === found.inviter.toLowerCase());
  return (
    <div className="max-w-lg space-y-6">
      <div className="flex items-center gap-4 rounded-2xl border bg-card p-5">
        <PersonAvatar name={found.inviter} size="lg" />
        <div className="min-w-0 space-y-1">
          <p className="truncate font-medium">{t("heading", { name: found.inviter })}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">{t("body")}</p>
        </div>
      </div>
      {firstTask && (
        <p className="rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm leading-relaxed">
          {t("firstTask", { name: found.inviter, title: firstTask.title })}
        </p>
      )}
      <AcceptForm token={token} inviter={found.inviter} people={people.filter((p) => !p.isTeam)} suggested={match?.id ?? null} />
    </div>
  );
}
