import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // exceljs and postgres run only on the server
  serverExternalPackages: ["exceljs", "postgres"],
  // The creative renderer reads its fonts and the logo from disk at runtime
  outputFileTracingIncludes: {
    "/**": ["./src/lib/creative/fonts/**", "./public/rino-logo.png", "./src/app/icon.png", "./content/knowledge/**"],
  },
  // Past-post images are uploaded through a Server Action (default limit 1 MB; Vercel's request limit is 4.5 MB)
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
