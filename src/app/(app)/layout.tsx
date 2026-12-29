import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { normalizeNavLayout } from "@/components/shell/nav-layout";
import { countIncoming } from "@/server/connections/queries";
import { getUserContext } from "@/server/context";
import { countInboxTasks } from "@/server/tasks/queries";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <AuthedShell>{children}</AuthedShell>
    </Suspense>
  );
}

/** Reads the session and settings at request time; redirects to sign-in when there is none. */
async function AuthedShell({ children }: { children: React.ReactNode }) {
  const { user, settings, userId } = await getUserContext();
  const [tasksWaiting, requestsWaiting] = await Promise.all([countInboxTasks(userId), countIncoming(userId)]);
  return (
    <AppShell
      user={{ name: user.name, email: user.email, image: user.image }}
      nav={normalizeNavLayout(settings.nav)}
      counts={{ inbox: tasksWaiting + requestsWaiting }}
    >
      {children}
    </AppShell>
  );
}
