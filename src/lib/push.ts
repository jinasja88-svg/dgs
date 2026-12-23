/**
 * 서버 → 모바일 앱 푸시 발송.
 * - Android: Firebase Cloud Messaging HTTP v1 (서비스 계정)
 * - iOS: APNs 직접 호출 (토큰 기반 인증, .p8 키)
 * 자격 증명 env 가 없으면 해당 플랫폼은 건너뛴다(오류 아님).
 */
import { createSign, sign as cryptoSign } from 'node:crypto';
import http2 from 'node:http2';
import { createAdminClient } from './supabase-admin';

export interface PushMessage {
  title: string;
  body: string;
  /** 알림 탭 시 이동할 사이트 내부 경로 (예: /sourcing-orders/123) */
  url?: string;
}

type SendResult = 'ok' | 'invalid-token' | 'error';

const b64url = (input: Buffer | string) => Buffer.from(input).toString('base64url');

/** env 에 \n 이 문자 그대로 들어간 PEM 을 복원 */
const normalizePem = (pem: string) => pem.replace(/\\n/g, '\n').trim();

// ───────────────────────── FCM (Android) ─────────────────────────

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function getServiceAccount(): ServiceAccount | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    // JSON 원문 또는 base64 인코딩 둘 다 허용
    const text = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const sa = JSON.parse(text) as ServiceAccount;
    if (!sa.project_id || !sa.client_email || !sa.private_key) return null;
    return sa;
  } catch {
    return null;
  }
}

let fcmToken: { value: string; expiresAt: number } | null = null;

async function getFcmAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (fcmToken && fcmToken.expiresAt - 60 > now) return fcmToken.value;

  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  )}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(normalizePem(sa.private_key));
  const assertion = `${unsigned}.${b64url(signature)}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`FCM 토큰 발급 실패 (${res.status})`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  fcmToken = { value: json.access_token, expiresAt: now + json.expires_in };
  return json.access_token;
}

async function sendFcm(sa: ServiceAccount, token: string, msg: PushMessage): Promise<SendResult> {
  const accessToken = await getFcmAccessToken(sa);
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: msg.title, body: msg.body },
        data: msg.url ? { url: msg.url } : {},
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (res.ok) return 'ok';
  const text = await res.text().catch(() => '');
  if (res.status === 404 || text.includes('UNREGISTERED')) return 'invalid-token';
  console.error('[push] FCM 발송 실패', res.status, text.slice(0, 300));
  return 'error';
}

// ───────────────────────── APNs (iOS) ─────────────────────────

interface ApnsConfig {
  keyId: string;
  teamId: string;
  privateKey: string;
  bundleId: string;
  host: string;
}

function getApnsConfig(): ApnsConfig | null {
  const keyId = process.env.APNS_KEY_ID?.trim();
  const teamId = process.env.APNS_TEAM_ID?.trim();
  const privateKey = process.env.APNS_PRIVATE_KEY?.trim();
  if (!keyId || !teamId || !privateKey) return null;
  return {
    keyId,
    teamId,
    privateKey: normalizePem(privateKey),
    bundleId: process.env.APNS_BUNDLE_ID?.trim() || 'com.naturebalance.ddalkkak',
    // 스토어·TestFlight 빌드는 production, Xcode 로 직접 설치한 개발 빌드는 sandbox
    host: process.env.APNS_ENV === 'sandbox' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com',
  };
}

let apnsJwt: { value: string; issuedAt: number } | null = null;

function getApnsJwt(cfg: ApnsConfig): string {
  const now = Math.floor(Date.now() / 1000);
  // APNs 는 토큰을 20분~60분 주기로 갱신하도록 요구한다
  if (apnsJwt && now - apnsJwt.issuedAt < 40 * 60) return apnsJwt.value;
  const unsigned = `${b64url(JSON.stringify({ alg: 'ES256', kid: cfg.keyId }))}.${b64url(
    JSON.stringify({ iss: cfg.teamId, iat: now })
  )}`;
  const signature = cryptoSign('sha256', Buffer.from(unsigned), {
    key: cfg.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  apnsJwt = { value: `${unsigned}.${b64url(signature)}`, issuedAt: now };
  return apnsJwt.value;
}

function sendApns(cfg: ApnsConfig, tokens: string[], msg: PushMessage): Promise<SendResult[]> {
  return new Promise((resolve) => {
    const results: SendResult[] = new Array(tokens.length).fill('error');
    if (!tokens.length) return resolve(results);

    const client = http2.connect(cfg.host);
    let pending = tokens.length;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      client.close();
      resolve(results);
    };
    const timer = setTimeout(() => {
      client.destroy();
      finish();
    }, 10_000);
    client.on('error', (err) => {
      console.error('[push] APNs 연결 실패', err.message);
      finish();
    });

    const payload = JSON.stringify({
      aps: { alert: { title: msg.title, body: msg.body }, sound: 'default' },
      ...(msg.url ? { url: msg.url } : {}),
    });
    const jwt = getApnsJwt(cfg);

    tokens.forEach((token, i) => {
      const req = client.request({
        ':method': 'POST',
        ':path': `/3/device/${token}`,
        authorization: `bearer ${jwt}`,
        'apns-topic': cfg.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'content-type': 'application/json',
      });
      let status = 0;
      let data = '';
      req.on('response', (headers) => {
        status = Number(headers[':status']);
      });
      req.on('data', (chunk) => {
        data += chunk;
      });
      const done = () => {
        if (status === 200) results[i] = 'ok';
        else if (status === 410 || data.includes('BadDeviceToken') || data.includes('Unregistered')) {
          results[i] = 'invalid-token';
        } else if (status) {
          console.error('[push] APNs 발송 실패', status, data.slice(0, 300));
        }
        if (--pending === 0) finish();
      };
      req.on('end', done);
      req.on('error', done);
      req.end(payload);
    });
  });
}

// ───────────────────────── 공개 API ─────────────────────────

/**
 * 사용자의 모든 기기로 푸시 발송. 실패해도 예외를 던지지 않는다
 * (알림 실패가 주문 처리 자체를 막으면 안 되므로).
 */
export async function sendPushToUser(userId: string, msg: PushMessage): Promise<{ sent: number }> {
  try {
    const admin = createAdminClient();
    const { data: rows, error } = await admin
      .from('push_tokens')
      .select('token, platform')
      .eq('user_id', userId);
    if (error || !rows?.length) return { sent: 0 };

    const invalid: string[] = [];
    let sent = 0;

    const sa = getServiceAccount();
    const androidTokens = rows.filter((r) => r.platform === 'android').map((r) => r.token as string);
    if (sa && androidTokens.length) {
      const results = await Promise.all(
        androidTokens.map((t) => sendFcm(sa, t, msg).catch(() => 'error' as SendResult))
      );
      results.forEach((r, i) => {
        if (r === 'ok') sent++;
        if (r === 'invalid-token') invalid.push(androidTokens[i]);
      });
    }

    const apns = getApnsConfig();
    const iosTokens = rows.filter((r) => r.platform === 'ios').map((r) => r.token as string);
    if (apns && iosTokens.length) {
      const results = await sendApns(apns, iosTokens, msg);
      results.forEach((r, i) => {
        if (r === 'ok') sent++;
        if (r === 'invalid-token') invalid.push(iosTokens[i]);
      });
    }

    // 앱 삭제 등으로 무효가 된 토큰 정리
    if (invalid.length) await admin.from('push_tokens').delete().in('token', invalid);

    return { sent };
  } catch (err) {
    console.error('[push] 발송 중 오류', err);
    return { sent: 0 };
  }
}

/**
 * 관리자(profiles.role = 'admin') 계정으로 로그인된 기기에만 푸시.
 * 로그아웃하면 그 기기의 토큰이 지워지므로(native-push.ts) 관리자로 로그인한 앱에만 간다.
 */
export async function sendPushToAdmins(msg: PushMessage): Promise<{ sent: number }> {
  try {
    const { data: admins } = await createAdminClient().from('profiles').select('id').eq('role', 'admin');
    if (!admins?.length) return { sent: 0 };
    const results = await Promise.all(admins.map((a) => sendPushToUser(a.id as string, msg)));
    return { sent: results.reduce((sum, r) => sum + r.sent, 0) };
  } catch (err) {
    console.error('[push] 관리자 알림 실패', err);
    return { sent: 0 };
  }
}

/** 세부 진행 단계가 바뀔 때 고객에게 보낼 문구. 알림이 필요 없는 단계는 null */
export function getOrderStagePush(stage: string, orderNumber: string): Pick<PushMessage, 'title' | 'body'> | null {
  switch (stage) {
    case 'cn_ordered':
      return { title: '구매 대행을 시작했습니다', body: `주문 ${orderNumber} 상품을 1688 판매자에게 주문했습니다.` };
    case 'warehouse_in':
      return { title: '물류센터에 입고되었습니다', body: `주문 ${orderNumber} 상품이 중국 물류센터에 도착해 검수 중입니다.` };
    case 'quote_sent':
      return { title: '국제운송비 견적이 도착했습니다', body: `주문 ${orderNumber}의 국제운송비를 확인하고 결제해 주세요. 결제 후 출고됩니다.` };
    case 'quote_paid':
      return { title: '국제운송비 결제가 완료되었습니다', body: `주문 ${orderNumber}의 출고를 준비합니다.` };
    case 'departed':
      return { title: '한국으로 출발했습니다', body: `주문 ${orderNumber}이(가) 중국에서 출고되어 한국으로 오고 있습니다.` };
    case 'customs':
      return { title: '통관 중입니다', body: `주문 ${orderNumber}이(가) 한국 세관에서 통관 절차를 밟고 있습니다.` };
    case 'kr_delivery':
      return { title: '국내 배송을 시작했습니다', body: `주문 ${orderNumber}이(가) 통관을 마치고 국내 택배로 배송 중입니다.` };
    default:
      return null;
  }
}

/** 주문 상태 변경 시 고객에게 보낼 문구. 알림이 필요 없는 상태는 null */
export function getOrderStatusPush(status: string, orderNumber: string): Pick<PushMessage, 'title' | 'body'> | null {
  switch (status) {
    case 'paid':
      return { title: '결제가 완료되었습니다', body: `주문 ${orderNumber}의 결제가 확인되었습니다.` };
    case 'purchasing':
      return { title: '구매 대행을 시작했습니다', body: `주문 ${orderNumber} 상품을 1688에서 구매하고 있습니다.` };
    case 'shipping':
      return { title: '상품이 발송되었습니다', body: `주문 ${orderNumber}이(가) 배송을 시작했습니다.` };
    case 'delivered':
      return { title: '배송이 완료되었습니다', body: `주문 ${orderNumber}이(가) 도착했습니다. 리뷰를 남겨주세요.` };
    case 'cancelled':
      return { title: '주문이 취소되었습니다', body: `주문 ${orderNumber}이(가) 취소 처리되었습니다.` };
    default:
      return null;
  }
}
