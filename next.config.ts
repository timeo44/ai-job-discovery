import type { NextConfig } from "next";

// Statischer Export für GitHub Pages. NEXT_PUBLIC_BASE_PATH wird im Deploy-Workflow
// auf "/<repo-name>" gesetzt; lokal bleibt er leer.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
