import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import './globals.css';
import Providers from './providers';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import SupportChatWidget from '@/components/SupportChatWidget';
import MobileBottomNav from '@/components/layout/MobileBottomNav';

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

  return (
    <html lang="ko">
      <body className="antialiased">
        <Providers>
          <Header />
          <div className="min-h-[calc(100vh-64px)]">{children}</div>
          <Footer />
          <MobileBottomNav />
          <SupportChatWidget />
        </Providers>
      </body>
    </html>
  );
}
