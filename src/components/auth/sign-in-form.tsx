"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { signIn } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { AuthCard, Field, FormError, FormNotice } from "./auth-card";

export function SignInForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  const next = safeNext(nextParam);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    setNotice(null);
    const { error } = await signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
      callbackURL: next,
    });
    setPending(false);
    if (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") setNotice(t("signIn.unverified"));
      else setError(error.message ?? t("genericError"));
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <AuthCard
      title={t("signIn.title")}
      description={t("signIn.subtitle")}
      footer={
        <>
          {t("signIn.noAccount")}{" "}
          <Link href={nextParam ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"} className="font-medium text-foreground underline-offset-4 hover:underline">
            {t("signIn.signUpLink")}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field id="email" type="email" label={t("email")} autoComplete="email" required autoFocus />
        <Field
          id="password"
          type="password"
          label={t("password")}
          autoComplete="current-password"
          required
          aside={
            <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">
              {t("signIn.forgot")}
            </Link>
          }
        />
        <FormError message={error} />
        {notice && <FormNotice>{notice}</FormNotice>}
        <Button type="submit" className="h-10 w-full" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {t("signIn.submit")}
        </Button>
      </form>
    </AuthCard>
  );
}
