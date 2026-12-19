import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/education",
        destination: "/fyp",
        permanent: false,
      },
      {
        source: "/novels",
        destination: "/fyp",
        permanent: false,
      },
      {
        source: "/entertainment",
        destination: "/fyp",
        permanent: false,
      },
      {
        source: "/entertainment/:id",
        destination: "/fyp",
        permanent: false,
      },
      {
        source: "/movies/:id",
        destination: "/fyp",
        permanent: false,
      },
      {
        source: "/admin/movies",
        destination: "/admin/uploads",
        permanent: false,
      },
    ];
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
