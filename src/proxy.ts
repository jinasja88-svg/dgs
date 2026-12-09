import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { updateSession } from '@/lib/supabase-middleware';
import { getSafeRedirectPath } from '@/lib/native-scheme';
import { buildContentSecurityPolicy, createNonce } from '@/lib/csp';

const protectedRoutes = ['/mypage', '/checkout', '/sourcing-orders', '/coupang'];
const authRoutes = ['/login', '/signup', '/reset-password'];


export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 페이지 요청에는 nonce 기반 CSP 를 건다. 요청 헤더에도 실어야 Next.js 가 렌더링하면서
  // 자기 스크립트에 같은 nonce 를 붙인다 (updateSession 이 이 요청 헤더를 그대로 넘긴다).
  // API 응답은 HTML 이 아니므로 next.config.ts 의 공통 헤더만 적용된다.
  const csp = pathname.startsWith('/api/') ? null : buildContentSecurityPolicy(createNonce());
  if (csp) request.headers.set('Content-Security-Policy', csp);

  const { supabaseResponse, user } = await updateSession(request);
  if (csp) supabaseResponse.headers.set('Content-Security-Policy', csp);

  // Protected routes - redirect to login if not authenticated
  if (protectedRoutes.some((route) => pathname.startsWith(route))) {
    if (!user) {
      const url = new URL('/login', request.url);
      url.searchParams.set('redirect', `${pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(url);
    }
  }

  // Admin routes - check DB role
  if (pathname.startsWith('/admin')) {
    if (!user) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    if (profile?.role !== 'admin') {
      return NextResponse.redirect(new URL('/', request.url));
    }
  }

  // Auth routes - redirect to mypage if already authenticated
  if (authRoutes.some((route) => pathname.startsWith(route))) {
    if (user) {
      return NextResponse.redirect(new URL(getSafeRedirectPath(request.nextUrl.searchParams.get('redirect')), request.url));
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
