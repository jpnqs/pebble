import { pageTitle } from "@/lib/page-title";
import { Suspense } from "react";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const generateMetadata = () => pageTitle("forgotPassword");

export default function Page() {
  return (
    <Suspense>
      <ForgotPasswordForm />
    </Suspense>
  );
}
