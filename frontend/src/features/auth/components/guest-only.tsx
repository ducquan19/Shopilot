"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";

import { useMe } from "@/lib/session";

/** Signed-in users opening /login or /signup go to Tổng quan. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const signedIn = me.data !== undefined;

  useEffect(() => {
    if (signedIn) router.replace("/overview");
  }, [signedIn, router]);

  return signedIn ? null : children;
}
