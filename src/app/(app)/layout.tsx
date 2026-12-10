import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/lib/session";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <AuthedShell>{children}</AuthedShell>
    </Suspense>
  );
}

/** Reads the session at request time; redirects to sign-in when there is none. */
async function AuthedShell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return <AppShell user={{ name: user.name, email: user.email, image: user.image }}>{children}</AppShell>;
}
