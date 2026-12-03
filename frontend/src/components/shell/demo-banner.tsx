import { InfoIcon } from "lucide-react";
import Link from "next/link";

/** DESIGN.md → demo-banner: full width under the top nav, for demo users only. */
export function DemoBanner({ signupHref = "/signup" }: { signupHref?: string }) {
  return (
    <div
      role="region"
      aria-label="Thông báo dữ liệu mẫu"
      className="w-full border-b border-outline bg-accent-container px-md py-2.5 sm:px-lg print:hidden text-on-accent-container xl:px-xl"
    >
      <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-sm">
        <p className="flex items-center gap-sm text-body-md">
          <InfoIcon className="size-4 shrink-0" aria-hidden="true" />
          Bạn đang dùng dữ liệu mẫu
        </p>
        <Link
          href={signupHref}
          className="text-title-md underline underline-offset-4 hover:opacity-80"
        >
          Đăng ký để lưu dữ liệu của bạn
        </Link>
      </div>
    </div>
  );
}
