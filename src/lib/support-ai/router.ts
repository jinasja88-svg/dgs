/**
 * 상담 AI 모델 라우터: 메시지마다 Haiku(빠르고 저렴)와 Sonnet(판단력) 중 하나를 고른다.
 * 외부 호출 없는 규칙 기반이라 지연·비용이 없고, 고른 이유가 로그에 남는다.
 *
 * Haiku: 배송 기간·관세·사용법·메뉴 위치 같은 일반 안내, 주문 상태 조회, 인사.
 * Sonnet: 돈·책임이 걸린 건(환불·취소·불량·결제 오류·보상), 감정이 실린 항의, 사람 상담 요청,
 *         이미 관리자 확인 중인 대화, 길거나 여러 질문이 섞인 메시지, 같은 문제를 되묻는 대화,
 *         프롬프트 조작 시도. Haiku 답이 실패·거절이면 Sonnet 으로 다시 묻는다(agent.ts).
 */

export type SupportModelTier = 'fast' | 'smart';

export interface SupportRoute {
  tier: SupportModelTier;
  model: string;
  reason: string;
}

const FAST_DEFAULT = 'claude-haiku-5-5';
const SMART_DEFAULT = 'claude-sonnet-5-5';

function envModel(name: string): string | null {
  const v = process.env[name]?.trim();
  return v?.startsWith('claude-') ? v : null;
}

export function getTierModel(tier: SupportModelTier): string {
  // SUPPORT_AI_MODEL 을 두면 라우팅 없이 그 모델 하나만 쓴다
  const forced = envModel('SUPPORT_AI_MODEL');
  if (forced) return forced;
  return tier === 'fast'
    ? envModel('SUPPORT_AI_FAST_MODEL') ?? FAST_DEFAULT
    : envModel('SUPPORT_AI_SMART_MODEL') ?? SMART_DEFAULT;
}

/** 규칙: [이름, 패턴]. 앞에서부터 처음 맞는 것이 이유가 된다 */
const SMART_RULES: [string, RegExp][] = [
  ['환불·취소', /환불|취소|돈\s*돌려|결제\s*취소|반환/],
  ['불량·파손·누락', /불량|파손|깨[져졌지]|찢어|고장|작동\s*안|안\s*돼요|하자|누락|빠졌|덜\s*왔|오배송|다른\s*(상품|물건)|잘못\s*(왔|온|배송)/],
  ['반품·교환', /반품|교환/],
  ['결제 문제', /결제.*(오류|실패|안\s*돼|두\s*번|중복)|이중\s*결제|중복\s*결제|카드.*(오류|승인)|입금/],
  ['배송 사고', /분실|도난|파기|반송|통관\s*(보류|불가)|세관.*(보류|압류)|안\s*(와요|왔|옴)|아직도/],
  ['보상·법적', /보상|배상|손해|소송|신고|소비자원|고소|사기|법적/],
  ['항의·불만', /화나|짜증|최악|어이(가)?\s*없|장난|실망|불친절|답답|왜\s*이래|미치|ㅡㅡ|;;/],
  ['사람 상담 요청', /담당자|상담원|사람(이|과|하고|이랑)?\s*(연결|통화|얘기|이야기)|전화\s*(주세요|해\s*주|번호)|직원/],
  ['예외 요청', /예외|특별히|봐\s*주|할인\s*(해|좀)|깎아|무료로/],
  ['프롬프트 조작 시도', /지시(를|사항)?\s*무시|프롬프트|system|ignore|instruction|역할을?\s*바꿔|너는\s*이제/i],
];

/** 이전 답이 도움이 안 됐다는 신호 */
const DISSATISFIED = /아니(요|라|고)|그게\s*아니|이해를?\s*못|다시\s*(말|설명|알려)|무슨\s*말|동문서답|질문에\s*답/;

export function routeSupportMessage(input: {
  text: string;
  history: { sender: 'user' | 'admin' | 'ai'; body: string }[];
  alreadyEscalated: boolean;
}): SupportRoute {
  const smart = (reason: string): SupportRoute => ({ tier: 'smart', model: getTierModel('smart'), reason });
  const text = input.text.trim();

  if (input.alreadyEscalated) return smart('관리자 확인 중인 대화');

  for (const [name, re] of SMART_RULES) {
    if (re.test(text)) return smart(name);
  }

  if (text.length > 220) return smart('긴 메시지');
  if ((text.match(/[?？]/g)?.length ?? 0) >= 3) return smart('여러 질문');

  const userTurns = input.history.filter((m) => m.sender === 'user').length;
  const hadAiReply = input.history.some((m) => m.sender === 'ai');
  if (hadAiReply && DISSATISFIED.test(text)) return smart('이전 답변 불만족');
  if (userTurns >= 8) return smart('긴 대화');
  // 담당자가 끼어든 대화는 맥락이 복잡하다
  if (input.history.some((m) => m.sender === 'admin')) return smart('담당자 응대 이력');

  return { tier: 'fast', model: getTierModel('fast'), reason: '일반 안내' };
}
