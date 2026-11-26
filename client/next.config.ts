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
