/** @type {import('next').NextConfig} */

// Where the Next server proxies /api in dev or when no reverse proxy sits in front.
// Server-side only (baked into the build); browsers always call relative /api (checklist I-02).
const API_INTERNAL_URL = process.env.API_INTERNAL_URL || "http://localhost:8000"

const nextConfig = {
  reactStrictMode: true,
  // Required by the Dockerfile, which copies .next/standalone (checklist I-01).
  output: "standalone",
  // Lets a second dev/build run use its own folder instead of clobbering a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // FastAPI list routes end in "/" (e.g. /api/tickets/). Next would strip that slash before
  // proxying, FastAPI then 307s to its own origin, and the browser drops the Authorization
  // header on that cross-origin redirect -> 401 -> "session expired". Keep the slash intact.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      {
        source: "/api/:path*/",
        destination: `${API_INTERNAL_URL}/api/:path*/`,
      },
      {
        source: "/api/:path*",
        destination: `${API_INTERNAL_URL}/api/:path*`,
      },
    ]
  },
}

module.exports = nextConfig
