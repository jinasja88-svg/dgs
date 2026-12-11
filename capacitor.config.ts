import type { CapacitorConfig } from '@capacitor/cli';

/**
 * 결제 중 웹뷰 안에서 열려야 하는 호스트 (하위 도메인 포함, https 만).
 * 여기에 없는 외부 사이트는 웹뷰가 아니라 시스템 브라우저에서 열린다.
 *
 * allowNavigation 에 넣지 않고 네이티브 AppLinkPlugin 이 직접 판정한다 — allowNavigation 에 넣은
 * 호스트는 Android 에서 네이티브 브리지(푸시·파일·공유 플러그인) 접근 권한까지 받기 때문이다.
 *
 * 특정 카드·간편결제에서 결제 화면이 외부 브라우저로 튀면 그 호스트를 여기에 추가하고
 * `npx cap sync` 후 앱을 다시 빌드한다. 급하면 CAPACITOR_ALLOW_ALL_NAVIGATION=true 로 sync 하면
 * 예전처럼 모든 호스트를 웹뷰에서 연다.
 */
const PAYMENT_HOSTS = [
  // 포트원 · PG(KG이니시스)
  'portone.io', 'iamport.co', 'iamport.kr', 'inicis.com',
  // 카드사 인증 (ISP · 안심클릭 · 앱카드)
  'kbcard.com', 'kbstar.com', 'shinhancard.com', 'shinhan.com', 'samsungcard.com', 'samsungcard.co.kr',
  'hyundaicard.com', 'lottecard.co.kr', 'bccard.com', 'hanacard.co.kr', 'hanaskcard.com',
  'nonghyup.com', 'wooricard.com', 'wooribank.com', 'citibank.co.kr', 'citicard.co.kr',
  'kakaobank.com', 'kbanknow.com', 'tossbank.com', 'suhyup.co.kr', 'jbbank.co.kr', 'kjbank.com',
  'jejubank.co.kr', 'busanbank.co.kr', 'knbank.co.kr', 'imbank.co.kr', 'dgb.co.kr', 'ibk.co.kr',
  'kdb.co.kr', 'standardchartered.co.kr', 'epostbank.go.kr', 'kfcc.co.kr', 'cu.co.kr',
  'vp.co.kr', 'kftc.or.kr', 'yessign.or.kr',
  // 간편결제
  'kakaopay.com', 'kakao.com', 'naver.com', 'payco.com', 'toss.im', 'tosspayments.com',
  'samsungpay.com', 'ssgpay.com', 'lpay.com', 'smilepay.co.kr',
];

const allowAllNavigation = process.env.CAPACITOR_ALLOW_ALL_NAVIGATION === 'true';

const config: CapacitorConfig = {
  appId: 'com.naturebalance.ddalkkak',
  appName: '딸깍소싱',
  webDir: 'out',
  server: {
    url: process.env.CAPACITOR_SERVER_URL || 'https://ddkksc.com',
    cleartext: false,
    // 결제(PG·카드사) 페이지는 네이티브 AppLinkPlugin 이 PAYMENT_HOSTS 로 판정해 웹뷰 안에서 연다.
    // 그 밖의 외부 사이트는 시스템 브라우저로 나가고, 카드사·간편결제 앱 스킴도 AppLinkPlugin 이 처리한다.
    ...(allowAllNavigation && { allowNavigation: ['*'] }),
  },
  plugins: {
    AppLink: {
      paymentHosts: PAYMENT_HOSTS,
    },
    // 네이티브 Google / Apple 로그인 (src/lib/native-social-login.ts). 쓰지 않는 SDK는 빌드에서 제외
    SocialLogin: {
      providers: { google: true, apple: true, facebook: false, twitter: false },
      logLevel: 1,
    },
    SplashScreen: {
      // 사이트 첫 화면이 그려지면 native-init.ts 가 SplashScreen.hide() 로 내린다.
      // 자동으로 내려가는 시간은 사이트가 응답하지 않을 때 스플래시에 갇히지 않게 하는 상한.
      launchAutoHide: true,
      launchShowDuration: 10000,
      launchFadeOutDuration: 250,
      backgroundColor: '#ff385c',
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
