import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // exceljs and postgres run only on the server
  serverExternalPackages: ["exceljs", "postgres"],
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
