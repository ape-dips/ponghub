import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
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
