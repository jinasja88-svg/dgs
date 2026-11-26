import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';

async function getUser() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

/** 앱이 권한 팝업을 띄우기 전에 로그인 여부를 확인하는 용도 */
export async function GET() {
  const user = await getUser();
  return NextResponse.json({ authenticated: !!user });
}

/** 기기 토큰 등록 — 같은 기기에 다른 계정이 로그인하면 토큰의 소유자를 바꾼다 */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  const platform = body?.platform;
  if (!token || token.length > 4096 || (platform !== 'ios' && platform !== 'android')) {
    return NextResponse.json({ error: '잘못된 요청입니다' }, { status: 400 });
  }

  const { error } = await createAdminClient()
    .from('push_tokens')
    .upsert(
      { user_id: user.id, token, platform, updated_at: new Date().toISOString() },
      { onConflict: 'token' }
    );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** 로그아웃 시 이 기기의 토큰 제거 */
export async function DELETE(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ ok: true });

  const body = await request.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!token) return NextResponse.json({ error: '잘못된 요청입니다' }, { status: 400 });

  const { error } = await createAdminClient()
    .from('push_tokens')
    .delete()
    .eq('token', token)
    .eq('user_id', user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
