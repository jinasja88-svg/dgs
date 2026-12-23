'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { createClient } from '@/lib/supabase';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Breadcrumb from '@/components/ui/Breadcrumb';
import type { Profile, SourcingCategory } from '@/types';

const MAX_PREFERRED = 5;

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredCategories, setPreferredCategories] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const supabase = createClient();

  const { data: categories } = useQuery<SourcingCategory[]>({
    queryKey: ['sourcing-categories'],
    queryFn: () => fetch('/api/sourcing/categories').then((r) => r.json()),
  });

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoadError('로그인이 필요합니다.'); return; }

      let { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single();

      if (!data) {
        const res = await supabase.from('profiles').upsert({
          id: user.id,
          email: user.email || '',
          name: user.user_metadata?.full_name || user.user_metadata?.name || '',
          avatar_url: user.user_metadata?.avatar_url || null,
        }).select().single();
        data = res.data;
        error = res.error;
      }

      if (error && !data) {
        console.error('[profile] load failed:', error.message);
        setLoadError('프로필을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
        return;
      }
      if (data) {
        const p = data as Profile;
        setProfile(p);
        setName(p.name || '');
        setPhone(p.phone || '');
        setPreferredCategories(p.preferred_categories || []);
      }
    }
    load();
  }, []);

  const toggleCategory = (catName: string) => {
    setPreferredCategories((prev) => {
      if (prev.includes(catName)) return prev.filter((c) => c !== catName);
      if (prev.length >= MAX_PREFERRED) {
        toast.error(`최대 ${MAX_PREFERRED}개까지 선택할 수 있습니다`);
        return prev;
      }
      return [...prev, catName];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      toast.error('프로필을 아직 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
      return;
    }
    setIsSaving(true);

    const { error } = await supabase
      .from('profiles')
      .update({ name, phone, preferred_categories: preferredCategories })
      .eq('id', profile.id);

    if (error) {
      console.error('[profile] save failed:', error.message);
      toast.error('저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    } else {
      toast.success('프로필이 저장되었습니다.');
    }
    setIsSaving(false);
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== '탈퇴' || isDeleting) return;
    setIsDeleting(true);
    try {
      const { isNative } = await import('@/lib/capacitor');
      if (isNative) {
        const { unregisterPushToken } = await import('@/lib/native-push');
        await unregisterPushToken();
      }
      const res = await fetch('/api/account', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || '탈퇴 처리에 실패했습니다.');
        setIsDeleting(false);
        return;
      }
      toast.success('탈퇴가 완료되었습니다. 이용해주셔서 감사합니다.');
      window.location.href = '/';
    } catch {
      toast.error('네트워크 오류로 탈퇴하지 못했습니다. 다시 시도해주세요.');
      setIsDeleting(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Breadcrumb items={[{ label: '마이페이지', href: '/mypage' }, { label: '프로필 설정' }]} />

      <h1 className="text-2xl font-bold text-text-primary mt-6 mb-8">프로필 설정</h1>

      {loadError && (
        <div role="alert" className="mb-6 p-3 bg-danger-5 border border-danger/20 rounded-[var(--radius-md)] text-sm text-danger">
          {loadError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <Input label="이메일" value={profile?.email || ''} disabled />
        <Input
          label="이름"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="이름을 입력하세요"
          autoComplete="name"
        />
        <Input
          label="연락처"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="010-0000-0000"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
        />

        {/* 취향 카테고리 */}
        {categories && categories.length > 0 && (
          <div>
            <p id="preferred-categories-label" className="text-sm font-medium text-muted">
              관심 카테고리
              <span className="ml-1.5 text-xs font-normal text-text-tertiary">
                {preferredCategories.length}/{MAX_PREFERRED}
              </span>
            </p>
            <p className="text-xs text-text-tertiary mt-0.5 mb-2">선택한 카테고리가 상품 검색 화면 맨 앞에 표시됩니다.</p>
            <div role="group" aria-labelledby="preferred-categories-label" className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const isSelected = preferredCategories.includes(cat.name);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategory(cat.name)}
                    aria-pressed={isSelected}
                    className={`flex items-center gap-1.5 px-3.5 min-h-9 border rounded-full text-[13px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-ink text-on-primary border-ink'
                        : 'bg-white border-border text-text-secondary hover:border-ink hover:text-ink'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <Button type="submit" size="lg" isLoading={isSaving} className="w-full">
          저장하기
        </Button>
      </form>

      {/* 회원탈퇴 */}
      <section className="mt-12 pt-6 border-t border-border">
        <h2 className="text-sm font-semibold text-text-primary mb-1.5">회원 탈퇴</h2>
        <p className="text-xs text-text-tertiary leading-relaxed mb-3">
          탈퇴하면 프로필, 배송지, 찜 목록, 검색 기록이 즉시 삭제되며 복구할 수 없습니다.
          주문·결제 기록은 관련 법령에 따라 5년간 보관한 뒤 파기합니다.
          진행 중인 주문이 있으면 배송 완료 또는 취소 후 탈퇴할 수 있습니다.
        </p>
        {!deleteOpen ? (
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex items-center min-h-11 text-sm text-danger underline underline-offset-2"
          >
            회원 탈퇴하기
          </button>
        ) : (
          <div className="p-4 border border-danger/30 bg-danger-5 rounded-[var(--radius-md)] space-y-3">
            <Input
              label="확인을 위해 '탈퇴'를 입력해 주세요"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value.trim())}
              placeholder="탈퇴"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={() => { setDeleteOpen(false); setDeleteConfirm(''); }}
              >
                취소
              </Button>
              <Button
                type="button"
                variant="danger"
                className="flex-1"
                isLoading={isDeleting}
                disabled={deleteConfirm !== '탈퇴'}
                onClick={handleDeleteAccount}
              >
                탈퇴하기
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
