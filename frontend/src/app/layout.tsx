import "@/styles/globals.css";

import type { Metadata } from "next";
import type { ReactNode } from "react";

import { THEME_INIT_SCRIPT } from "@/lib/theme";

import { FONT_VARIABLES } from "./fonts";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Shopilot",
  description: "Nhà phân tích dữ liệu riêng cho cửa hàng của bạn",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={FONT_VARIABLES} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
