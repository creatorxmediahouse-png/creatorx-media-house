import type { NextConfig } from "next";
const config: NextConfig = {
  async rewrites() { return [{source: "/", destination: "/studio.html"}]; },
  async redirects() { return [{source: "/index.html", destination: "/", permanent: true}]; }
};
export default config;
