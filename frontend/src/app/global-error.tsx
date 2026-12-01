"use client";

import "@/styles/globals.css";

import { RouteError } from "@/components/shell/route-error";
import { THEME_INIT_SCRIPT } from "@/lib/theme";

import { FONT_VARIABLES } from "./fonts";

/**
 * Errors in the root layout itself. It replaces the whole document, so it brings its own
 * <html>, styles, fonts and theme (Next.js docs → error.js, Global Error).
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="vi" className={FONT_VARIABLES} suppressHydrationWarning>
      <head>
        <title>Có lỗi · Shopilot</title>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <RouteError retry={retry} fullPage />
      </body>
    </html>
  );
}
