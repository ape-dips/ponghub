import type { NextConfig } from "next";

if (process.env.NODE_ENV === "development") {
  process.env.NEXT_DISABLE_TURBOPACK = "1";
}

const internalApiBaseUrl = process.env.INTERNAL_API_BASE_URL ?? "http://127.0.0.1:5000";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/backend/:path*",
        destination: `${internalApiBaseUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
