/**
 * 주문 일시 중단 스위치.
 * 배송 준비가 끝나기 전까지는 기본값이 "중단"이다. 다시 열려면 Vercel 환경변수
 * NEXT_PUBLIC_ORDERS_PAUSED=false 를 넣고 재배포한다 (NEXT_PUBLIC_ 은 빌드 때 박힌다).
 * 서버(주문 생성 API)와 화면(주문·결제 버튼), 상담 AI 안내가 모두 이 값을 따른다.
 */
export const ORDERS_PAUSED = process.env.NEXT_PUBLIC_ORDERS_PAUSED !== 'false';

export const ORDERS_PAUSED_TITLE = '아직 주문할 수 없습니다';
export const ORDERS_PAUSED_MESSAGE =
  '현재 배송 준비 중이라 주문을 받지 않고 있습니다. 상품 검색, 찜, 장바구니 담기는 그대로 이용하실 수 있으며, 주문이 열리면 공지사항으로 알려 드리겠습니다.';
