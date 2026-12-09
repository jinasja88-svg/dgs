/**
 * 페이지 응답에 붙는 Content-Security-Policy.
 *
 * 스크립트는 요청마다 새로 만든 nonce 가 붙은 것(Next.js 가 자동으로 붙인다)과, 그 스크립트가
 * 직접 불러온 것('strict-dynamic': 포트원 결제 SDK, 다음 우편번호)만 실행된다. 상품 설명처럼
 * 외부에서 온 HTML 에 스크립트가 섞여 들어와도 nonce 가 없어 실행되지 않는다.
 *
 * 결제(PG·카드사) 화면은 호스트가 많고 수시로 바뀌므로 frame/connect/form 은 https 전체를 허용한다.
 * 상품 설명의 인라인 style 속성과 토스트 라이브러리 때문에 style 은 'unsafe-inline' 을 유지한다
 * (style-src 에 nonce 를 넣으면 'unsafe-inline' 이 무시되므로 넣지 않는다).
 */
export function buildContentSecurityPolicy(nonce: string, isDev = process.env.NODE_ENV === 'development'): string {
  const directives = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? ` 'unsafe-eval'` : ''}`,
    `style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net`,
    `img-src 'self' data: blob: https:`,
    `font-src 'self' data: https://cdn.jsdelivr.net`,
    `connect-src 'self' https: wss:${isDev ? ' ws:' : ''}`,
    `frame-src 'self' https:`,
    `worker-src 'self' blob:`,
    `media-src 'self' data: blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self' https:`,
    `frame-ancestors 'self'`,
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ];
  return directives.join('; ');
}

export function createNonce(): string {
  return btoa(crypto.randomUUID());
}
