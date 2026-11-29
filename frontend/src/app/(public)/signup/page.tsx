import type { Metadata } from "next";

import { AuthForm } from "@/features/auth/components/auth-form";
import { GuestOnly } from "@/features/auth/components/guest-only";

export const metadata: Metadata = { title: "Đăng ký · Shopilot" };

export default function SignupPage() {
  return (
    <GuestOnly>
      <AuthForm mode="signup" />
    </GuestOnly>
  );
}
