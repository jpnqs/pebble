/** Server entry for /people/[id]: header, 1:1 agenda, waiting-ons, meetings and notes of one person. */
import { Hourglass, MessagesSquare, UserX } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { PersonConnection } from "@/features/connections/person-connection";
import { PersonMeetings } from "@/features/meetings/person-meetings";
import { QuickAddViewDefaults } from "@/features/quick-add/view-defaults";
import { ListSection, TaskList, ViewSkeleton } from "@/features/tasks";
import { getUserContext } from "@/server/context";
import { PersonHeader } from "../components/person-header";
import { PersonNotes } from "../components/person-notes";
import { WaitingBoard } from "../components/waiting-board";
import { getPerson, listAgendaTasks, listWaitingTasks, waitingSince } from "../queries";

export function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ViewSkeleton rows={5} />}>
      {params.then(({ id }) => (
        <PersonData id={id} />
      ))}
    </Suspense>
  );
}

async function PersonData({ id }: { id: string }) {
  const t = await getTranslations("people.person");
  const parsed = z.uuid().safeParse(id);
  const ctx = await getUserContext();
  const person = parsed.success ? await getPerson(ctx, parsed.data) : null;
  if (!person) {
    return (
      <div className="space-y-4">
        <EmptyState icon={UserX}>{t("notFound")}</EmptyState>
        <div className="text-center">
          <Button variant="ghost" asChild>
            <Link href="/people">{t("backToPeople")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const [agenda, waiting] = await Promise.all([
    listAgendaTasks(ctx, person.id),
    listWaitingTasks(ctx, { personId: person.id }),
  ]);
  const listCtx = { today: ctx.today, weekStartsOn: ctx.weekStartsOn };

  return (
    <div key={person.id}>
      <QuickAddViewDefaults defaults={{ people: [person.name] }} />
      <PersonHeader person={{ id: person.id, name: person.name, team: person.team, isTeam: person.isTeam }} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-10">
          <ListSection
            title={person.isTeam ? t("teamAgenda") : t("agenda")}
            icon={<MessagesSquare className="size-4" />}
            count={agenda.length}
            hint={t("agendaHint")}
          >
            <TaskList
              id={`person:${person.id}:agenda`}
              tasks={agenda}
              ctx={listCtx}
              sortable={false}
              hidePeople={[person.id]}
              addPlacement={{ kind: "anytime" }}
              addDefaults={{ people: [{ personId: person.id, role: "related" }] }}
              addLabel={t("agendaAdd")}
              aria-label={t("agenda")}
              emptyState={<p className="px-2 py-1 text-sm text-muted-foreground/80">{t("agendaEmpty")}</p>}
            />
          </ListSection>

          <ListSection
            title={t("waitingOn", { name: person.name })}
            icon={<Hourglass className="size-4" />}
            count={waiting.length}
          >
            <WaitingBoard
              mode="person"
              personId={person.id}
              idPrefix={`person:${person.id}:waiting`}
              tasks={waiting}
              since={waitingSince(waiting, ctx.settings.timezone, person.id)}
              ctx={listCtx}
              emptyState={<p className="px-2 py-1 text-sm text-muted-foreground/80">{t("waitingEmpty")}</p>}
            />
          </ListSection>

          <Suspense fallback={null}>
            <PersonMeetings personId={person.id} />
          </Suspense>
        </div>
        <div className="space-y-6">
          <Suspense fallback={null}>
            <PersonConnection person={{ id: person.id, name: person.name, isTeam: person.isTeam }} />
          </Suspense>
          <PersonNotes key={person.id} personId={person.id} notes={person.notes} />
        </div>
      </div>
    </div>
  );
}
