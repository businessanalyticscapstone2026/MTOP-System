import path from "node:path";

import type { NextConfig } from "next";

// The npm workspace is hoisted: the lock file and node_modules live at the
// repository root, two levels above this app. Pinning the Turbopack root keeps
// module resolution inside the workspace, so a stray package.json in a parent
// directory can never make Turbopack fail with "Could not find the Next.js
// package (next/package.json)" — which surfaces as a 500 in the browser.
const workspaceRoot = path.join(__dirname, "..", "..");

// The sandbox/preview build runs inside an iframe on another host, so framing
// protection is applied to production deployments only (or when embedding is
// explicitly allowed). Deployments should additionally set a
// Content-Security-Policy frame-ancestors directive.
const allowEmbedding =
  process.env.NODE_ENV !== "production" || process.env.SBTF_ALLOW_EMBEDDING === "true";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=()" },
  ...(allowEmbedding ? [] : [{ key: "X-Frame-Options", value: "SAMEORIGIN" }]),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: {
    root: workspaceRoot,
  },
  // Development servers are reached through the preview proxy, whose host must
  // be allowed for Next.js dev assets to load.
  allowedDevOrigins: ["**.e2b.app", "**.arena.ai"],
  // The web application talks to Supabase directly (no custom REST API), so no
  // rewrites or proxying are required.
  experimental: {
    // Server Actions are used for every mutation; keep payloads small.
    serverActions: {
      bodySizeLimit: "2mb",
    },
    // Protected console pages must not be reused from the client router cache
    // after sign-out, role changes or account suspension. `dynamic: 0` disables
    // caching for dynamic segments; `static` has a 30-second floor in Next.js,
    // so keep it at the minimum rather than the previous 180 seconds.
    staleTimes: {
      dynamic: 0,
      static: 30,
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        // Certificates and documents are always delivered through signed URLs.
        source: "/verify/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        // Belt-and-braces for the authenticated consoles: even if a route is
        // rendered statically by mistake, browsers and shared caches must not
        // retain the HTML or RSC payload.
        source: "/admin/:path*",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0, must-revalidate" }],
      },
      {
        source: "/staff/:path*",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0, must-revalidate" }],
      },
      {
        source: "/login",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
