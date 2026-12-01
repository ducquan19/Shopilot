"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";

import { useMe } from "@/lib/session";

/**
 * Owners opening /login or /signup go to Tổng quan. Demo users stay: "Đăng ký để lưu dữ liệu
 * của bạn" on the demo banner leads here, and signing up or in replaces the demo session.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const owner = me.data?.user.role === "owner";

  useEffect(() => {
    if (owner) router.replace("/overview");
  }, [owner, router]);

  return owner ? null : children;
}
