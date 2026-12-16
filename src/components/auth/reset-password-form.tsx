"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { AuthCard, Field, FormError, FormNotice } from "./auth-card";

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const params = useSearchParams();
  const token = params.get("token");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  const backLink = (
    <Link href="/sign-in" className="hover:text-foreground">
      {t("forgot.back")}
    </Link>
  );

  if (!token || params.get("error")) {
    return (
      <AuthCard title={t("reset.title")} footer={backLink}>
        <FormError message={t("reset.invalid")} />
      </AuthCard>
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const newPassword = String(new FormData(e.currentTarget).get("password"));
    setPending(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword, token: token! });
    setPending(false);
    if (error) return setError(error.message ?? t("genericError"));
    setDone(true);
  }

  return (
    <AuthCard title={t("reset.title")} footer={backLink}>
      {done ? (
        <div className="space-y-4">
          <FormNotice>{t("reset.done")}</FormNotice>
          <Button asChild className="h-10 w-full">
            <Link href="/sign-in">{t("signIn.submit")}</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field
            id="password"
            type="password"
            label={t("newPassword")}
            hint={t("passwordHint")}
            autoComplete="new-password"
            minLength={10}
            required
            autoFocus
          />
          <FormError message={error} />
          <Button type="submit" className="h-10 w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {t("reset.submit")}
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
