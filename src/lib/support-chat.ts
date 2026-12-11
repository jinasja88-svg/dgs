/**
 * 자체 실시간 고객센터 채팅 — 열기 트리거.
 * 사이드바/푸터의 "고객센터" 버튼이 이 이벤트를 dispatch 하고,
 * 전역 SupportChatWidget 이 수신해 패널을 연다.
 */
export const SUPPORT_CHAT_OPEN_EVENT = 'open-support-chat';

/**
 * 채팅 메시지 목록 합치기. 폴링·실시간·전송 응답이 서로 다른 시점의 목록을 들고 오므로
 * 덮어쓰면 늦게 도착한 옛 목록이 방금 받은 메시지를 지웠다가 다음 폴링에 다시 보여 준다.
 * 메시지는 지워지지 않으니 id 기준 합집합을 시간순으로 유지한다. 바뀐 게 없으면 prev 를 그대로 돌려준다.
 */
export function mergeChatMessages<T extends { id: string; created_at: string }>(prev: T[], incoming: T[]): T[] {
  const known = new Set(prev.map((m) => m.id));
  const added = incoming.filter((m) => !known.has(m.id));
  if (added.length === 0) return prev;
  // 실시간 payload 와 REST 응답의 시각 표기가 다를 수 있어 문자열이 아닌 시각으로 비교 (같으면 도착 순서 유지)
  return [...prev, ...added].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

export function openSupportChat() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(SUPPORT_CHAT_OPEN_EVENT));
}
