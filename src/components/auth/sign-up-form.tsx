"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { signUp } from "@/lib/auth-client";
import { AuthCard, Field, FormError, FormNotice } from "./auth-card";

export function SignUpForm() {
  const t = useTranslations("auth");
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
      callbackURL: "/today",
    });
    if (error) {
      setPending(false);
      return setError(error.message ?? t("genericError"));
    }
    // Without email verification the account is signed in right away; otherwise wait for the link.
    if (data?.token) return window.location.assign("/today");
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
          <Link href="/sign-in" className="font-medium text-foreground underline-offset-4 hover:underline">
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
          {t("signUp.submit")}
        </Button>
      </form>
    </AuthCard>
  );
}
