import type { NextConfig } from "next";

/**
 * The frontend calls the API on its own origin (`/api/v1/...`, src/lib/api.ts). In production
 * Caddy routes `/api` to the backend before Next.js sees it; in `next dev` this rewrite does it,
 * so the browser talks to one origin and the session cookie works. Override with BACKEND_URL.
 */
const backendUrl =
  process.env.BACKEND_URL ??
  (process.env.NODE_ENV === "development" ? "http://localhost:3001" : undefined);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return backendUrl ? [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }] : [];
  },
};

export default nextConfig;
