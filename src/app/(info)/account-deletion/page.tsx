import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: '계정 삭제 안내' };

// 앱 스토어(Google Play 데이터 보안) 계정 삭제 URL로 등록된 공개 페이지.
// 삭제 범위는 DELETE /api/account 와 개인정보처리방침 5항에 맞춰 둔다.
export default function AccountDeletionPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-2xl sm:text-3xl font-bold text-text-primary mb-8">딸깍소싱 계정 삭제 안내</h1>
      <div className="bg-white border border-border rounded-[var(--radius-lg)] p-5 sm:p-8 text-sm text-text-secondary leading-relaxed space-y-8">
        <p>
          딸깍소싱(운영: 주식회사 네이처발란스) 계정과 관련 개인정보는 앱 또는 웹사이트에서 직접 삭제하거나,
          이메일로 삭제를 요청할 수 있습니다.
        </p>

        <section>
          <h2 className="text-lg font-semibold text-text-primary mb-3">1. 앱·웹에서 직접 삭제하기</h2>
          <ol className="list-decimal pl-5 space-y-1">
            <li>딸깍소싱 앱 또는 ddkksc.com에 로그인합니다.</li>
            <li>하단 탭의 <strong>마이</strong> → <strong>프로필 설정 · 회원 탈퇴</strong>로 이동합니다.</li>
            <li>화면 아래 <strong>회원 탈퇴</strong>에서 확인 문구 &ldquo;탈퇴&rdquo;를 입력하고 탈퇴하면 즉시 처리됩니다.</li>
          </ol>
          <p className="mt-3">
            결제 완료·구매 중·배송 중인 주문이 있으면 배송 완료 또는 취소 후 탈퇴할 수 있습니다.
            결제 전 주문은 탈퇴 시 자동으로 취소됩니다.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-text-primary mb-3">2. 이메일로 삭제 요청하기</h2>
          <p>
            로그인할 수 없는 경우 가입한 이메일 주소로{' '}
            <a href="mailto:jinasja88@ddkksc.com" className="text-primary-active underline break-all">jinasja88@ddkksc.com</a>으로
            &ldquo;계정 삭제 요청&rdquo;이라고 보내 주세요. 본인 확인 후 영업일 기준 7일 이내에 처리하고 결과를 회신합니다.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-text-primary mb-3">3. 삭제되는 정보</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>프로필(이름, 이메일, 전화번호) 및 로그인 정보</li>
            <li>배송지 주소, 찜 목록, 검색 기록</li>
            <li>고객센터 채팅·문의 내역, 작성한 리뷰</li>
            <li>푸시 알림 토큰 등 기기 정보</li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-text-primary mb-3">4. 법령에 따라 보관되는 정보</h2>
          <p>
            「전자상거래 등에서의 소비자보호에 관한 법률」에 따라 아래 기록은 계정 삭제 후에도 아래 기간 동안 보관한 뒤
            파기합니다. 보관 기록은 본인을 식별할 수 없도록 처리됩니다.
          </p>
          <ul className="list-disc pl-5 mt-3 space-y-1">
            <li>주문·결제 및 재화 공급에 관한 기록, 반품·환불 기록: 5년</li>
            <li>소비자 불만 또는 분쟁 처리에 관한 기록: 3년</li>
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-text-primary mb-3">5. 계정은 유지하고 일부 정보만 삭제하기</h2>
          <p>
            배송지와 찜 목록은 마이페이지에서, 최근 검색어는 검색창에서 언제든지 삭제할 수 있습니다. 그 밖의 정보 삭제는 위 이메일로
            요청해 주세요.
          </p>
        </section>

        <p>
          자세한 내용은 <Link href="/privacy" className="text-primary underline">개인정보처리방침</Link>을 확인해 주세요.
        </p>
      </div>
    </div>
  );
}
