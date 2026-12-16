"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { signUp } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { AuthCard, Field, FormError, FormNotice } from "./auth-card";

export function SignUpForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  const next = safeNext(nextParam);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    setPending(true);
    setError(null);
    const { data, error } = await signUp.email({
      name: String(form.get("name")),
      email,
      password: String(form.get("password")),
      callbackURL: next,
    });
    if (error) {
      setPending(false);
      return setError(error.message ?? t("genericError"));
    }
    // Without email verification the account is signed in right away (the response set the session
    // cookie, as with sign-in): go on, e.g. back to the invite link that sent them here.
    if (data?.token) {
      router.replace(next);
      router.refresh();
      return;
    }
    setPending(false);
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <AuthCard title={t("signUp.checkEmailTitle")}>
        <FormNotice>{t("signUp.checkEmailBody", { email: sentTo })}</FormNotice>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("signUp.title")}
      description={t("signUp.subtitle")}
      footer={
        <>
          {t("signUp.hasAccount")}{" "}
          <Link href={nextParam ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"} className="font-medium text-foreground underline-offset-4 hover:underline">
            {t("signUp.signInLink")}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field id="name" label={t("name")} autoComplete="name" required autoFocus />
        <Field id="email" type="email" label={t("email")} autoComplete="email" required />
        <Field
          id="password"
          type="password"
          label={t("password")}
          hint={t("passwordHint")}
          autoComplete="new-password"
          minLength={10}
          required
        />
        <FormError message={error} />
        <Button type="submit" className="h-10 w-full" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {t("signUp.submit")}
        </Button>
      </form>
    </AuthCard>
  );
}
