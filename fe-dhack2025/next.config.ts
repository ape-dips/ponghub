import type { NextConfig } from "next";

if (process.env.NODE_ENV === "development") {
  process.env.NEXT_DISABLE_TURBOPACK = "1";
}

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;
