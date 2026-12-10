import { Suspense } from "react";
import { FocusHosts } from "@/features/routines/focus-hosts";
import { requireUser } from "@/lib/session";

/**
 * Focus screens (routines): no sidebar, no tab bar, one thing at a time.
 * The root layout already provides theme, i18n and toasts.
 */
export default function FocusLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Authed>{children}</Authed>
    </Suspense>
  );
}

async function Authed({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <div className="min-h-dvh bg-background">
      {children}
      <FocusHosts />
    </div>
  );
}
