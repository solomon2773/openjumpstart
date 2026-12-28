import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Left off on purpose. With it on, the first visit to a new address gets
  // a placeholder with status 200 even when the page does not exist. Off,
  // the first visit waits for the real page, so the status is always right
  // (200, 308 or 404), which search engines rely on.
  partialPrefetching: false,
  experimental: {
    // Keep rendered pages in memory only. A restart then always starts
    // from what is in the database, and the app can run on a read-only
    // disk, which some cloud hosts require.
    isrFlushToDisk: false,
  },
  // One self-contained folder for Docker and the cloud install templates.
  output: "standalone",
  outputFileTracingIncludes: {
    // Database migrations run when the server starts, so ship the SQL files.
    "/*": ["./drizzle/**/*"],
  },
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The design view in the admin screen shows a draft's preview beside its form,
      // so previews may be framed by this site itself. Nothing else may be framed at all.
      { source: "/preview/:path*", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
};

export default nextConfig;
