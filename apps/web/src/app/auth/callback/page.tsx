"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { setStoredToken } from "@/lib/api";

function CallbackInner() {
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    const token = params.get("token");
    if (token) {
      setStoredToken(token);
      router.replace("/dashboard");
    } else {
      router.replace("/login?oauthError=missing_token");
    }
  }, [params, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 text-sm text-slate-600">
      Completing Google sign-in...
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-100 text-sm text-slate-600">
          Signing in...
        </div>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
