import { Be_Vietnam_Pro, JetBrains_Mono, Space_Grotesk } from "next/font/google";

/* Shared by the root layout and global-error.tsx (which renders its own <html>). */

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-be-vietnam-pro",
});

/** Display face: the brand font of the Shopilot wordmark, also used for headings. */
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin", "vietnamese"],
  weight: ["500", "700"],
  display: "swap",
  variable: "--font-space-grotesk",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "700"],
  display: "swap",
  variable: "--font-jetbrains-mono",
});

/** Class names that define the three font variables on <html>. */
export const FONT_VARIABLES = `${beVietnamPro.variable} ${spaceGrotesk.variable} ${jetBrainsMono.variable}`;
