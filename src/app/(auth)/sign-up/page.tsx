import { pageTitle } from "@/lib/page-title";
import { Suspense } from "react";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const generateMetadata = () => pageTitle("signUp");

export default function Page() {
  return (
    <Suspense>
      <SignUpForm />
    </Suspense>
  );
}
