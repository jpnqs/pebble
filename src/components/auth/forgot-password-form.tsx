"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { AuthCard, Field, FormError, FormNotice } from "./auth-card";

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    setPending(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setPending(false);
    if (error) return setError(error.message ?? t("genericError"));
    setSentTo(email);
  }

  return (
    <AuthCard
      title={t("forgot.title")}
      description={t("forgot.subtitle")}
      footer={
        <Link href="/sign-in" className="hover:text-foreground">
          {t("forgot.back")}
        </Link>
      }
    >
      {sentTo ? (
        <FormNotice>{t("forgot.sent", { email: sentTo })}</FormNotice>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field id="email" type="email" label={t("email")} autoComplete="email" required autoFocus />
          <FormError message={error} />
          <Button type="submit" className="h-10 w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {t("forgot.submit")}
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
