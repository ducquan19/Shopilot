"use client";

import { ArrowLeftIcon, ArrowRightIcon, EyeIcon, EyeOffIcon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";

import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { errorBody, errorCode, GENERIC_ERROR_MESSAGE } from "@/lib/api-errors";
import { zodResolver } from "@/lib/form-resolver";

import { type AuthFormValues, loginSchema, signupFormSchema } from "../auth.schemas";
import { useLogin, useSignup } from "../hooks/use-auth-mutations";
import { AuthShowcase } from "./auth-showcase";
import { TryNowButton } from "./try-now-button";

type Mode = "login" | "signup";

const COPY = {
  login: {
    title: "Đăng nhập",
    subtitle: "Chào mừng bạn quay lại với cửa hàng của mình.",
    submit: "Đăng nhập",
    switchText: "Chưa có tài khoản?",
    switchLabel: "Đăng ký",
    switchHref: "/signup",
  },
  signup: {
    title: "Đăng ký",
    subtitle: "Tạo tài khoản để lưu dữ liệu và lịch sử hỏi đáp của cửa hàng.",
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
  const ids = { email: useId(), password: useId(), confirmPassword: useId() };
  const login = useLogin();
  const signup = useSignup();
  const mutation = mode === "login" ? login : signup;
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<AuthFormValues>({
    resolver: zodResolver<AuthFormValues>(mode === "login" ? loginSchema : signupFormSchema),
    defaultValues: { email: "", password: "", confirmPassword: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(({ email, password }) => {
    // The confirmation is checked in the browser only; the API takes email + password.
    mutation.mutate(
      { email, password },
      {
        onError: (error) => {
          // Field errors from the API (VALIDATION_ERROR details) go under each field.
          for (const detail of errorBody(error)?.details ?? []) {
            if (detail.field === "email" || detail.field === "password") {
              form.setError(detail.field, { message: detail.message });
            }
          }
        },
      },
    );
  });

  const pending = mutation.isPending;
  const requestError = mutation.isError ? formErrorMessage(mutation.error) : null;

  return (
    <main className="grid min-h-screen bg-surface lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="flex min-h-screen flex-col gap-xl p-md sm:p-xl">
        <header className="flex items-center justify-between gap-md">
          <Logo />
          <Link
            href="/"
            className="group inline-flex items-center gap-xs text-title-md text-on-surface-muted transition-colors hover:text-on-surface"
          >
            <ArrowLeftIcon
              className="size-4 transition-transform group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
            Trang chủ
          </Link>
        </header>
        <div className="flex flex-1 items-center justify-center">
          {/* The form fades up, its sections 60ms apart (DESIGN.md → Shapes & Motion). */}
          <div className="enter-up enter-stagger flex w-full max-w-[400px] flex-col gap-lg rounded-lg border border-outline bg-surface p-xl shadow-overlay lg:border-0 lg:p-0 lg:shadow-none">
            <div className="flex flex-col gap-xs">
              <h1 className="text-headline-md">{copy.title}</h1>
              <p className="text-body-md text-pretty text-on-surface-muted">{copy.subtitle}</p>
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
                <div className="relative">
                  <Input
                    id={ids.password}
                    type={showPassword ? "text" : "password"}
                    className="pr-11"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder={mode === "login" ? "Nhập mật khẩu" : "Ít nhất 8 ký tự"}
                    aria-invalid={errors.password ? true : undefined}
                    aria-describedby={errors.password ? `${ids.password}-error` : undefined}
                    {...form.register("password")}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((shown) => !shown)}
                    className="absolute inset-y-0 right-0 inline-flex w-10 cursor-pointer items-center justify-center rounded-r-md text-on-surface-muted transition-colors hover:text-on-surface"
                  >
                    {showPassword ? (
                      <EyeOffIcon key="hide" className="pop-in size-4" aria-hidden="true" />
                    ) : (
                      <EyeIcon key="show" className="pop-in size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </FormField>
              {mode === "signup" ? (
                <FormField
                  id={ids.confirmPassword}
                  label="Xác nhận mật khẩu"
                  error={errors.confirmPassword?.message}
                >
                  {/* Follows the eye toggle above, so both fields show or hide together. */}
                  <Input
                    id={ids.confirmPassword}
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Nhập lại mật khẩu"
                    aria-invalid={errors.confirmPassword ? true : undefined}
                    aria-describedby={
                      errors.confirmPassword ? `${ids.confirmPassword}-error` : undefined
                    }
                    {...form.register("confirmPassword")}
                  />
                </FormField>
              ) : null}

              {requestError ? (
                <p
                  role="alert"
                  className="enter-up rounded-md bg-danger-container px-3 py-sm text-label-md text-danger"
                >
                  {requestError}
                </p>
              ) : null}

              <Button
                type="submit"
                className="group h-11 w-full"
                disabled={pending}
                aria-busy={pending}
              >
                {pending ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : null}
                {copy.submit}
                {pending ? null : (
                  <ArrowRightIcon
                    className="transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                )}
              </Button>
            </form>

            <div className="flex flex-col gap-md">
              <p className="flex items-center gap-md text-label-md text-on-surface-muted before:h-px before:flex-1 before:bg-outline after:h-px after:flex-1 after:bg-outline">
                hoặc
              </p>
              <TryNowButton variant="secondary" />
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
        </div>
        <p className="text-label-md text-on-surface-muted">
          Shopilot chỉ trả lời từ dữ liệu bạn đã tải lên.
        </p>
      </div>
      <AuthShowcase className="hidden lg:flex" />
    </main>
  );
}
