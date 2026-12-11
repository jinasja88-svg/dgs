import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { getSupportHistory } from '@/lib/support-history';

// 로그인 사용자 본인의 상담·문의 이력 (채팅 상담, 1:1 문의, 반품·교환)
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 });

  try {
    return NextResponse.json(await getSupportHistory(user.id));
  } catch (err) {
    console.error('[cs/history]', err);
    return NextResponse.json({ error: '이력을 불러오지 못했습니다' }, { status: 500 });
  }
}
