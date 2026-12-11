import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { isAdmin } from '@/lib/auth';
import { getSupportHistory } from '@/lib/support-history';

// 관리자: 계정 한 개의 상담·문의 이력
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 });
  if (!(await isAdmin(user.id))) return NextResponse.json({ error: '권한이 없습니다' }, { status: 403 });

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: '잘못된 요청입니다' }, { status: 400 });

  const { data: profile } = await createAdminClient()
    .from('profiles')
    .select('id, email, name, created_at')
    .eq('id', id)
    .maybeSingle();
  if (!profile) return NextResponse.json({ error: '사용자를 찾을 수 없습니다' }, { status: 404 });

  try {
    return NextResponse.json({ profile, ...(await getSupportHistory(id, { forAdmin: true })) });
  } catch (err) {
    console.error('[admin/support-history]', err);
    return NextResponse.json({ error: '이력을 불러오지 못했습니다' }, { status: 500 });
  }
}
