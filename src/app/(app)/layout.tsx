import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { normalizeNavLayout } from "@/components/shell/nav-layout";
import { getUserContext } from "@/server/context";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <AuthedShell>{children}</AuthedShell>
    </Suspense>
  );
}

/** Reads the session and settings at request time; redirects to sign-in when there is none. */
async function AuthedShell({ children }: { children: React.ReactNode }) {
  const { user, settings } = await getUserContext();
  return (
    <AppShell user={{ name: user.name, email: user.email, image: user.image }} nav={normalizeNavLayout(settings.nav)}>
      {children}
    </AppShell>
  );
}
