import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';

/** 진행 중이라 탈퇴 전에 마무리(또는 취소)가 필요한 주문 상태 */
const ACTIVE_ORDER_STATUSES = ['paid', 'purchasing', 'shipping'];

/**
 * 회원탈퇴.
 * - 개인정보(프로필·배송지·찜·검색기록·푸시 토큰)는 즉시 삭제/비식별화한다.
 * - 주문·결제 기록은 전자상거래법상 5년 보관 의무가 있어 남긴다.
 *   그래서 auth 사용자는 soft delete(식별정보 해시 처리, 로그인 불가)로 지워
 *   주문 행의 user_id 참조가 깨지지 않게 한다.
 */
export async function DELETE() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const admin = createAdminClient();

  const { count, error: countError } = await admin
    .from('sourcing_orders')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .in('status', ACTIVE_ORDER_STATUSES);
  if (countError) {
    return NextResponse.json({ error: '주문 상태를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.' }, { status: 500 });
  }
  if (count && count > 0) {
    return NextResponse.json(
      {
        error: `진행 중인 주문이 ${count}건 있습니다. 배송 완료 또는 취소 후 탈퇴할 수 있습니다.`,
        code: 'ACTIVE_ORDERS',
      },
      { status: 409 }
    );
  }

  // 결제 전 주문은 취소 처리
  await admin
    .from('sourcing_orders')
    .update({ status: 'cancelled' })
    .eq('user_id', user.id)
    .eq('status', 'pending');

  // 개인정보 삭제 — 일부 테이블 실패가 탈퇴 자체를 막지 않도록 개별 처리하되, 실패는 기록
  // (반품 접수 cs_returns 는 주문·환불 기록의 일부라 주문과 함께 보존한다)
  const personalTables = [
    'push_tokens',
    'shipping_addresses',
    'sourcing_wishlist_items',
    'search_history',
    'cs_chat_conversations', // 메시지는 FK cascade로 함께 삭제
    'cs_inquiries',
    'sourcing_reviews',
    'coupang_user_costs',
    'user_api_usage_daily',
    'user_blocks',
  ];
  for (const table of personalTables) {
    const { error } = await admin.from(table).delete().eq('user_id', user.id);
    if (error) console.error(`[account-delete] ${table} 삭제 실패`, error.message);
  }
  {
    const { error } = await admin.from('review_reports').delete().eq('reporter_id', user.id);
    if (error) console.error('[account-delete] review_reports 삭제 실패', error.message);
  }

  const { error: profileError } = await admin
    .from('profiles')
    .update({
      email: `deleted-${user.id}@deleted.invalid`,
      name: null,
      phone: null,
      avatar_url: null,
      business_info: null,
    })
    .eq('id', user.id);
  if (profileError) {
    console.error('[account-delete] 프로필 비식별화 실패', profileError.message);
    return NextResponse.json({ error: '탈퇴 처리에 실패했습니다. 고객센터로 문의해주세요.' }, { status: 500 });
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, true);
  if (deleteError) {
    console.error('[account-delete] 계정 삭제 실패', deleteError.message);
    return NextResponse.json({ error: '탈퇴 처리에 실패했습니다. 고객센터로 문의해주세요.' }, { status: 500 });
  }

  // 현재 브라우저의 세션 쿠키 정리
  await supabase.auth.signOut().catch(() => {});

  return NextResponse.json({ ok: true });
}
