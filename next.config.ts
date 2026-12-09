import type { NextConfig } from "next";

const securityHeaders = [
  // 페이지의 Content-Security-Policy 는 요청마다 nonce 가 필요해 src/proxy.ts 에서 붙인다 (src/lib/csp.ts).
  // 여기서는 proxy 를 거치지 않는 응답까지 포함해 iframe 삽입만 막는다 (클릭재킹 방지).
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Permissions-Policy', value: 'geolocation=(), microphone=(), camera=(self), payment=(self)' },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.1688.com",
      },
      {
        protocol: "https",
        hostname: "**.alicdn.com",
      },
      {
        protocol: "https",
        hostname: "gppserrdbfznhcekafaz.supabase.co",
      },
    ],
  },
};

export default nextConfig;
