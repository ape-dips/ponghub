import type { NextConfig } from "next";

if (process.env.NODE_ENV === "development") {
  process.env.NEXT_DISABLE_TURBOPACK = "1";
}

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  turbopack: {
    root: __dirname,
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
