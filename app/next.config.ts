import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  serverExternalPackages: ['onnxruntime-node'],
  partialPrefetching: true,
};

export default nextConfig;
