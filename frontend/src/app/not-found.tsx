import type { Metadata } from "next";
import Link from "next/link";

import { HangingBag } from "@/components/illustrations/hanging-bag";
import { StatusScreen } from "@/components/shell/status-screen";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Không tìm thấy trang · Shopilot" };

/** 404 for any unknown URL: the empty bag, swaying on its string. */
export default function NotFound() {
  return (
    <StatusScreen
      fullPage
      illustration={<HangingBag parallax={false} className="w-28" />}
      eyebrow="404"
      title="Không tìm thấy trang này"
      description="Đường dẫn có thể đã thay đổi hoặc trang không còn tồn tại."
      actions={
        <>
          <Button asChild>
            <Link href="/">Về Trang chủ</Link>
          </Button>
          <Button variant="secondary" asChild>
            <Link href="/overview">Mở Tổng quan</Link>
          </Button>
        </>
      }
    />
  );
}
