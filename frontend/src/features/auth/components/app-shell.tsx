"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";

import { BottomNav } from "@/components/shell/bottom-nav";
import { BrandLoader } from "@/components/shell/brand-loader";
import { DemoBanner } from "@/components/shell/demo-banner";
import { TopNav } from "@/components/shell/top-nav";
import { ErrorState } from "@/components/ui/error-state";
import { isUnauthorized } from "@/lib/api-errors";

import { useMe } from "@/lib/session";
import { useSignOut } from "../hooks/use-sign-out";

/**
 * Signed-in app shell: top nav, demo banner for demo users, then the page; on mobile a
 * bottom tab bar. No sidebar.
 * Signed-out users (401 on GET /api/v1/me) are sent to /login and never see app pages.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const signOut = useSignOut();
  const router = useRouter();
  const signedOut = isUnauthorized(me.error);

  useEffect(() => {
    if (signedOut) router.replace("/login");
  }, [signedOut, router]);

  if (!me.data) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        {me.isError && !signedOut ? (
          <ErrorState onRetry={() => void me.refetch()} />
        ) : (
          <BrandLoader />
        )}
      </div>
    );
  }

  return (
    // Under 640px the fixed bottom tab bar covers the last 64px, so the page ends above it.
    <div className="flex min-h-screen flex-col max-sm:pb-[calc(4rem+env(safe-area-inset-bottom))]">
      <TopNav workspaceName={me.data.workspace.name} onSignOut={() => signOut.mutate()} />
      {me.data.user.role === "demo" ? <DemoBanner /> : null}
      {children}
      <BottomNav />
    </div>
  );
}
