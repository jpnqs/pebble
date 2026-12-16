import { pageTitle } from "@/lib/page-title";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth/sign-in-form";

export const generateMetadata = () => pageTitle("signIn");

export default function Page() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
