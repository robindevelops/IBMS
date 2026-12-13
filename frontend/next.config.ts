import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // The browser calls /api/... on this site; Next.js forwards it to the IBMS API so the
  // session cookie is first-party and no CORS is needed. Set IBMS_API_URL on the server.
  async rewrites() {
    const api = process.env.IBMS_API_URL ?? "http://127.0.0.1:4000";
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
  // Keep the dev-only Next.js badge away from the sidebar footer
  devIndicators: { position: "bottom-right" },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
