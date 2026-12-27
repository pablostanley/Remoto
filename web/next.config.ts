import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,

  async redirects() {
    // Remoto had accounts until 2.0. Older CLIs and saved links still open these.
    return [
      ...['/cli-auth', '/session/:path*'].map((source) => ({ source, destination: '/update', permanent: false })),
      ...['/login', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/callback', '/dashboard/:path*'].map(
        (source) => ({ source, destination: '/', permanent: false })
      ),
    ];
  },

  async headers() {
    return [
      {
        // Every page
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
        ],
      },
      {
        // Session links carry a secret, so never say where people came from.
        // This goes last because later rules win.
        source: '/s',
        headers: [
          {
            key: 'Referrer-Policy',
            value: 'no-referrer',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
