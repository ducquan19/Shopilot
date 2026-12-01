import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { api, unwrap } from "@/lib/api";

import type { Credentials } from "../auth.schemas";
import { meQueryKey } from "@/lib/session";

/** Sign in, then go to Tổng quan (F01). */
export function useLogin() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: (body: Credentials) => unwrap(api.POST("/api/v1/auth/login", { body })),
    onSuccess: (me) => {
      // Drop the previous session's data (e.g. a demo user's Shop mẫu) before showing the new one.
      queryClient.clear();
      queryClient.setQueryData(meQueryKey, me);
      router.replace("/overview");
    },
  });
}

/** Sign up (signed in automatically, empty workspace), then go to the upload screen (F01). */
export function useSignup() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: (body: Credentials) => unwrap(api.POST("/api/v1/auth/signup", { body })),
    onSuccess: (me) => {
      // Drop the previous session's data (e.g. a demo user's Shop mẫu) before showing the new one.
      queryClient.clear();
      queryClient.setQueryData(meQueryKey, me);
      router.replace("/data/upload");
    },
  });
}

/** "Dùng thử ngay" (F02): new demo user + temporary workspace from the sample data, then Tổng quan. */
export function useTryNow() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/auth/demo")),
    onSuccess: (me) => {
      queryClient.clear();
      queryClient.setQueryData(meQueryKey, me);
      router.replace("/overview");
    },
  });
}
