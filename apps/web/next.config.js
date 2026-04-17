/** @type {import('next').NextConfig} */

/**
 * Next.js 14 configuration.
 *
 * Key settings:
 * - Transpile the shared workspace package so Next.js can process its TypeScript
 * - Configure image domains for course thumbnails and avatars
 * - Enable strict mode for React 18 concurrent features
 */
const nextConfig = {
  // Strict mode catches potential issues with React concurrent features
  reactStrictMode: true,

  // Keep production deploys from failing on existing lint debt.
  // Linting should run separately in CI or locally.
  eslint: {
    ignoreDuringBuilds: true,
  },

  // Transpile the shared workspace package (it's TypeScript, not pre-built)
  transpilePackages: ['@elearning/shared'],

  // Image optimization — allow external domains for avatars and thumbnails
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.amazonaws.com', // AWS S3 / CloudFront
      },
      {
        protocol: 'https',
        hostname: '**.r2.cloudflarestorage.com', // Cloudflare R2
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos', // Lorem Picsum — fallback
      },
      {
        protocol: 'https',
        hostname: 'fastly.picsum.photos',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'loremflickr.com', // Topic-matched course thumbnails
      },
    ],
  },

  // Expose public environment variables to the browser bundle
  // These are safe to expose — they don't contain secrets
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
};

module.exports = nextConfig;
