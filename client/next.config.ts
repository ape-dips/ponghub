import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  experimental: {
    // When a coding agent runs `next dev`/`next build` and an advisory exists,
    // the default reminder exits the command instead of starting it, which
    // breaks unattended agents and Playwright's webServer at random. Security
    // upgrades arrive as Dependabot PRs (security-* groups) instead.
    agentUpgrade: false,
    // Workers for type checking, page data and static generation. The default
    // is one per core less one (19 on a 20-thread laptop) for 17 pages: measured
    // on the owner's laptop, 4 built in 10-13s against 15-28s, with 8 Node
    // processes and 0.4 GB instead of 24 and 1.4 GB. CI and Vercel have ~4 cores.
    cpus: 4,
  },
  typescript: {
    // Type-check the app only. The default tsconfig.json also covers tests/**
    // and scripts/**, which Next 16.3+ would then fail the build on.
    tsconfigPath: "tsconfig.app.json",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow, noarchive, nosnippet",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
