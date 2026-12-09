import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { isGoogleConfigured } from "@/lib/googleAuth";

export const dynamic = "force-dynamic";

export default function Page() {
  const googleEnabled = isGoogleConfigured() || process.env.NODE_ENV !== "production";
  return (
    <Suspense>
      <AuthForm mode="signup" googleEnabled={googleEnabled} />
    </Suspense>
  );
}
