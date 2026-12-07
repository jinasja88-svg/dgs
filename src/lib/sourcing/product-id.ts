/** 1688 상품 ID는 숫자만으로 이뤄진다. 임의 문자열로 유료 조회를 일으키지 못하게 형식을 확인한다. */
export function isValidProductId(id: unknown): id is string {
  return typeof id === 'string' && /^\d{6,20}$/.test(id);
}
