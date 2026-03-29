import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: [
    "@ssafy-mhk/e-ver",
    "three",
    "@pixiv/three-vrm",
    "@pixiv/three-vrm-core",
    "@pixiv/three-vrm-materials-hdr-emissive-multiplier",
    "@pixiv/three-vrm-materials-mtoon",
    "@pixiv/three-vrm-materials-v0compat",
    "@pixiv/three-vrm-node-constraint",
    "@pixiv/three-vrm-springbone",
  ],
  experimental: {
    externalDir: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "via.placeholder.com",
      }
    ]
  },
  async rewrites() {
    return [
      // 로컬 개발: /api/v1/* → backend (Docker 또는 로컬)
      { source: "/api/v1/:path*", destination: "http://localhost:8000/api/v1/:path*" },
      // 로컬 개발: /assets/* → /api/assets/* (API route에서 ever/data/assets/ 서빙)
      { source: "/assets/:path*", destination: "/api/assets/:path*" },
      // 로컬 개발: /static/* → /api/static/* (API route에서 ever/data/ 서빙)
      { source: "/static/:path*", destination: "/api/static/:path*" },
    ];
  },
  turbopack: {
    rules: {
      "*.md": {
        loaders: ["raw-loader"],
        as: "*.js",
      },
    },
  },
};

export default nextConfig;
