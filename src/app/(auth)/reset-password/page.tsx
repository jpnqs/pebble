import { pageTitle } from "@/lib/page-title";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const generateMetadata = () => pageTitle("resetPassword");

export default function Page() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
