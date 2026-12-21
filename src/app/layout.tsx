import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { headers } from 'next/headers';
import './globals.css';
import Providers from './providers';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import SupportChatWidget from '@/components/SupportChatWidget';
import MobileBottomNav from '@/components/layout/MobileBottomNav';
import BootSplash from '@/components/BootSplash';
import { bootSplashScript } from '@/lib/boot-splash';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ff385c',
};

export const metadata: Metadata = {
  title: {
    default: '딸깍소싱 - 1688 중국 소싱 대행',
    template: '%s | 딸깍소싱',
  },
  description: '원클릭으로 쉽고 투명한 1688 중국 소싱 대행 플랫폼. 단일 단가, 실시간 환율, 배송 추적까지.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: '딸깍소싱',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // CSP nonce 는 요청마다 달라야 하므로 모든 페이지를 요청 시점에 렌더링한다.
  // 빌드 때 미리 만들어 둔 HTML 에는 nonce 가 없어 스크립트가 전부 차단된다 (src/proxy.ts, src/lib/csp.ts).
  await connection();
  // 첫 페인트 전에 앱 여부를 표시하는 인라인 스크립트에 같은 nonce 를 붙인다 (src/proxy.ts 가 요청 헤더에 CSP 를 싣는다)
  const csp = (await headers()).get('content-security-policy') ?? '';
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];

  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: bootSplashScript() }} />
        <link rel="preload" href="/fonts/boot-splash-b.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/boot-splash-r.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="antialiased">
        <BootSplash />
        <Providers>
          <Header />
          <div
            data-app-content
            className="min-h-[calc(100vh-64px)] min-h-[calc(100dvh-64px)]"
          >
            {children}
          </div>
          <Footer />
          <MobileBottomNav />
          <SupportChatWidget />
        </Providers>
      </body>
    </html>
  );
}
