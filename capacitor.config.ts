import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.naturebalance.ddalkkak',
  appName: '딸깍소싱',
  webDir: 'out',
  server: {
    url: process.env.CAPACITOR_SERVER_URL || 'https://ddkksc.com',
    cleartext: false,
    // 결제(PG·카드사) 페이지가 앱 안에서 이어지도록 외부 호스트 이동을 허용한다.
    // 일반 외부 링크는 native-init.ts가 시스템 브라우저로 보내고,
    // 카드사·간편결제 앱 스킴은 네이티브 AppLinkPlugin이 처리한다.
    allowNavigation: ['*'],
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 2000,
      backgroundColor: '#ffffff',
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#ffffff',
    },
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#ffffff',
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#ffffff',
    preferredContentMode: 'mobile',
  },
};

export default config;
