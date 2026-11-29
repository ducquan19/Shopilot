"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { useForm } from "react-hook-form";

import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { errorBody, errorCode, GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { zodResolver } from "@/lib/form-resolver";

import { type Credentials, loginSchema, signupSchema } from "../auth.schemas";
import { useLogin, useSignup } from "../hooks/use-auth-mutations";

type Mode = "login" | "signup";

const COPY = {
  login: {
    title: "Đăng nhập",
    submit: "Đăng nhập",
    switchText: "Chưa có tài khoản?",
    switchLabel: "Đăng ký",
    switchHref: "/signup",
  },
  signup: {
    title: "Đăng ký",
    submit: "Đăng ký",
    switchText: "Đã có tài khoản?",
    switchLabel: "Đăng nhập",
    switchHref: "/login",
  },
} as const;

const INVALID_CREDENTIALS = "Email hoặc mật khẩu không đúng";
const EMAIL_TAKEN = "Email này đã được đăng ký";

/** Message shown above the submit button for a failed request; never technical. */
function formErrorMessage(error: unknown): string {
  switch (errorCode(error)) {
    case "INVALID_CREDENTIALS":
      return INVALID_CREDENTIALS;
    case "EMAIL_TAKEN":
      return errorBody(error)?.message || EMAIL_TAKEN;
    case "VALIDATION_ERROR":
      return "Thông tin chưa hợp lệ, vui lòng kiểm tra lại";
    default:
      return GENERIC_ERROR_MESSAGE;
  }
}

/** Sign-in / sign-up card (F01, DESIGN.md → login, signup). */
export function AuthForm({ mode }: { mode: Mode }) {
  const copy = COPY[mode];
  const ids = { email: useId(), password: useId() };
  const login = useLogin();
  const signup = useSignup();
  const mutation = mode === "login" ? login : signup;

  const form = useForm<Credentials>({
    resolver: zodResolver(mode === "login" ? loginSchema : signupSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    mutation.mutate(values, {
      onError: (error) => {
        // Field errors from the API (VALIDATION_ERROR details) go under each field.
        for (const detail of errorBody(error)?.details ?? []) {
          if (detail.field === "email" || detail.field === "password") {
            form.setError(detail.field, { message: detail.message });
          }
        }
      },
    });
  });

  const pending = mutation.isPending;
  const requestError = mutation.isError ? formErrorMessage(mutation.error) : null;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-md">
      <div className="flex w-full max-w-[420px] flex-col gap-lg rounded-lg border border-outline bg-surface p-xl shadow-overlay">
        <div className="flex flex-col items-center gap-sm text-center">
          <Logo />
          <h1 className="pt-xs text-headline-md">{copy.title}</h1>
        </div>

        <form className="flex flex-col gap-md" noValidate onSubmit={onSubmit}>
          <FormField id={ids.email} label="Email" error={errors.email?.message}>
            <Input
              id={ids.email}
              type="email"
              autoComplete="email"
              placeholder="ten@cuahang.vn"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? `${ids.email}-error` : undefined}
              {...form.register("email")}
            />
          </FormField>
          <FormField id={ids.password} label="Mật khẩu" error={errors.password?.message}>
            <Input
              id={ids.password}
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder={mode === "login" ? "Nhập mật khẩu" : "Ít nhất 8 ký tự"}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? `${ids.password}-error` : undefined}
              {...form.register("password")}
            />
          </FormField>

          {requestError ? (
            <p
              role="alert"
              className="rounded-md bg-danger-container px-3 py-sm text-label-md text-danger"
            >
              {requestError}
            </p>
          ) : null}

          <Button type="submit" className="h-11 w-full" disabled={pending} aria-busy={pending}>
            {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
            {copy.submit}
          </Button>
        </form>

        <div className="flex flex-col gap-md border-t border-outline pt-md">
          {/* "Dùng thử ngay" is enabled in SHP-028 once the demo flow (SHP-011) exists. */}
          <Tooltip content="Sắp có">
            <span tabIndex={0} className="block rounded-md">
              <Button variant="secondary" className="h-11 w-full" disabled>
                Dùng thử ngay
              </Button>
            </span>
          </Tooltip>
          <p className="text-center text-body-md text-on-surface-muted">
            {copy.switchText}
            <Link
              href={copy.switchHref}
              className="ml-xs text-title-md text-primary hover:text-primary-hover hover:underline"
            >
              {copy.switchLabel}
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
