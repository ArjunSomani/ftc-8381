/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Primary stat pages are server components; nothing client-only for core content.
  experimental: {},
};

export default nextConfig;
