// 리뷰 등 사용자 작성 글의 기본 금칙어 필터(App Store 가이드라인 1.2).
// 띄어쓰기·특수문자로 끊어 쓴 경우도 잡도록 비교 전에 공백과 기호를 지운다.
const BLOCKED_WORDS = [
  '씨발', 'ㅅㅂ', '씨빨', '시빨', '좆', 'ㅈㄴ', '존나', '병신', 'ㅂㅅ', '븅신',
  '개새끼', '개새기', '미친놈', '미친년', '닥쳐', '엠창', '느금', '니애미',
  '창녀', '걸레년', '섹스', '야동', '한남충', '김치녀', '틀딱',
  'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'dick', 'porn', 'nigger', 'faggot',
];

export function containsBlockedWord(text: string): boolean {
  const normalized = text.toLowerCase().replace(/[\s\p{P}\p{S}0-9]/gu, '');
  return BLOCKED_WORDS.some((w) => normalized.includes(w));
}
