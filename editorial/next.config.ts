import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // サーバー(Cloud Run)用に、必要なファイルだけをまとめた最小構成を出力する
  output: "standalone",
};

export default nextConfig;
