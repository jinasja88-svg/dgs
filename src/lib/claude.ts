/**
 * Claude API 공용 클라이언트 — 키 순환.
 * 사용 순서: CLAUDE123 → CLAUDE321 → ANTHROPIC_API_KEY.
 * 앞 키가 한도/크레딧 소진으로 막히면 쿨다운 동안 다음 키로 넘어가고, 쿨다운이 끝나면 다시 앞 키부터 사용한다.
 * 번역(src/lib/translation/translator.ts)과 1:1 상담 AI(src/lib/support-ai)가 함께 쓴다.
 */
import Anthropic from '@anthropic-ai/sdk';

type KeyState = { key: string; label: string; disabledUntil: number };

let keyStates: KeyState[] | null = null;
const clients = new Map<string, Anthropic>();

function getKeyStates(): KeyState[] {
  if (keyStates) return keyStates;
  const candidates: Array<[string, string | undefined]> = [
    ['CLAUDE123', process.env.CLAUDE123],
    ['CLAUDE321', process.env.CLAUDE321],
    ['ANTHROPIC_API_KEY', process.env.ANTHROPIC_API_KEY],
  ];
  const seen = new Set<string>();
  keyStates = [];
  for (const [label, key] of candidates) {
    const trimmed = key?.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    keyStates.push({ key: trimmed, label, disabledUntil: 0 });
  }
  return keyStates;
}

export function hasClaudeKeys(): boolean {
  return getKeyStates().length > 0;
}

function getClient(key: string): Anthropic {
  let client = clients.get(key);
  if (!client) {
    // 429는 SDK 내부 재시도 대신 즉시 다음 키로 넘기기 위해 재시도 0
    client = new Anthropic({ apiKey: key, maxRetries: 0, timeout: 30_000 });
    clients.set(key, client);
  }
  return client;
}

const RATE_LIMIT_COOLDOWN_MS = 60_000;
const EXHAUSTED_COOLDOWN_MS = 60 * 60_000;

/** 키를 바꿔서 재시도할 가치가 있는 에러면 쿨다운(ms)을, 아니면 null을 반환 */
function keyCooldownFor(error: unknown): number | null {
  if (error instanceof Anthropic.RateLimitError) {
    const retryAfter = Number(error.headers?.get('retry-after'));
    return Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : RATE_LIMIT_COOLDOWN_MS;
  }
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return EXHAUSTED_COOLDOWN_MS;
  }
  if (error instanceof Anthropic.APIError) {
    if (error.status === 402 || error.type === 'billing_error') return EXHAUSTED_COOLDOWN_MS;
    // 크레딧 부족은 400 invalid_request_error로 오는 경우가 있어 메시지로 보조 판별
    if (error.status === 400 && /credit balance/i.test(error.message)) return EXHAUSTED_COOLDOWN_MS;
  }
  return null;
}

function supportsServerFallback(model: string): boolean {
  return !model.startsWith('claude-haiku');
}

/**
 * 사용 가능한 키로 Messages API를 호출한다. 모든 키가 막혔거나 재시도할 수 없는 오류면 null.
 * 거절(refusal)을 피하려고 서버측 fallback을 켠다 (지원하는 모델만).
 */
export async function createClaudeMessage(
  params: Omit<Anthropic.Beta.MessageCreateParamsNonStreaming, 'betas' | 'fallbacks'>,
  options: { label: string; timeoutMs?: number }
): Promise<Anthropic.Beta.BetaMessage | null> {
  const now = Date.now();
  const available = getKeyStates().filter((s) => s.disabledUntil <= now);

  // Haiku 는 서버측 fallback 을 지원하지 않아(400) 빼고 보낸다. 거절이면 호출한 쪽이 상위 모델로 다시 묻는다
  const fallback = supportsServerFallback(params.model)
    ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
    : {};

  for (const state of available) {
    try {
      return await getClient(state.key).beta.messages.create(
        { ...params, ...fallback },
        options.timeoutMs ? { timeout: options.timeoutMs } : undefined
      );
    } catch (error) {
      const cooldown = keyCooldownFor(error);
      if (cooldown === null) {
        console.error(`[${options.label}] Claude call failed:`, error instanceof Error ? error.message : error);
        return null;
      }
      state.disabledUntil = Date.now() + cooldown;
      console.warn(`[${options.label}] ${state.label} unavailable, switching key (cooldown ${Math.round(cooldown / 1000)}s)`);
    }
  }
  return null;
}

/** 응답의 text 블록을 이어 붙인다. 거절이면 null */
export function getClaudeText(response: Anthropic.Beta.BetaMessage | null): string | null {
  if (!response || response.stop_reason === 'refusal') return null;
  const text = response.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('')
    .trim();
  return text || null;
}
