'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, Trash2, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import Breadcrumb from '@/components/ui/Breadcrumb';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Modal from '@/components/ui/Modal';
import Skeleton from '@/components/ui/Skeleton';

interface ShippingAddress {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  address: string;
  address_detail: string | null;
  postal_code: string | null;
  is_default: boolean;
  created_at: string;
}

const EMPTY_FORM = {
  label: '',
  recipient: '',
  phone: '',
  address: '',
  address_detail: '',
  postal_code: '',
  is_default: false,
};

export default function AddressesPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const { data, isLoading, isError, refetch } = useQuery<ShippingAddress[]>({
    queryKey: ['shipping-addresses'],
    queryFn: async () => {
      const r = await fetch('/api/addresses');
      if (!r.ok) throw new Error('배송지를 불러오지 못했습니다');
      return r.json();
    },
  });
  // 오류 응답({ error })이 와도 목록 렌더링이 깨지지 않게 배열만 쓴다
  const addresses = Array.isArray(data) ? data : [];

  const addMutation = useMutation({
    mutationFn: (body: typeof EMPTY_FORM) =>
      fetch('/api/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || '배송지를 저장하지 못했습니다. 다시 시도해 주세요.');
        return data;
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shipping-addresses'] });
      toast.success('배송지가 추가되었습니다');
      setShowModal(false);
      setForm(EMPTY_FORM);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) =>
      fetch(`/api/addresses/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_default: true }),
      }).then((r) => {
        if (!r.ok) throw new Error('기본 배송지를 변경하지 못했습니다. 다시 시도해 주세요.');
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shipping-addresses'] });
      toast.success('기본 배송지로 설정했습니다');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      fetch(`/api/addresses/${id}`, { method: 'DELETE' }).then((r) => {
        if (!r.ok) throw new Error('배송지를 삭제하지 못했습니다. 다시 시도해 주세요.');
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shipping-addresses'] });
      toast.success('배송지가 삭제되었습니다');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.label || !form.recipient || !form.phone || !form.address) {
      toast.error('배송지 이름, 받는 분, 연락처, 주소를 모두 입력해 주세요');
      return;
    }
    addMutation.mutate(form);
  };

  return (
    <div className="max-w-lg mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Breadcrumb items={[{ label: '마이페이지', href: '/mypage' }, { label: '배송지 관리' }]} />

      <div className="flex items-center justify-between gap-3 mt-6 mb-8">
        <h1 className="text-2xl font-bold text-text-primary">배송지 관리</h1>
        <Button size="sm" className="min-h-11 flex-shrink-0" onClick={() => setShowModal(true)}>
          <Plus className="w-4 h-4 mr-1" aria-hidden="true" /> 배송지 추가
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : isError ? (
        <div role="alert" className="text-center py-16">
          <p className="text-sm text-text-secondary mb-4">배송지를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
          <Button variant="secondary" onClick={() => refetch()}>다시 시도</Button>
        </div>
      ) : addresses.length === 0 ? (
        <div className="text-center py-16">
          <MapPin className="w-12 h-12 text-muted-soft mx-auto mb-4" aria-hidden="true" />
          <p className="text-text-primary font-medium mb-1">등록된 배송지가 없습니다</p>
          <p className="text-sm text-text-tertiary mb-5">자주 쓰는 배송지를 등록해 두면 주문할 때 바로 선택할 수 있습니다.</p>
          <Button onClick={() => setShowModal(true)}>배송지 추가</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className={`bg-white border rounded-[var(--radius-lg)] p-5 ${
                addr.is_default ? 'border-primary' : 'border-border'
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-semibold text-text-primary truncate">{addr.label}</span>
                  {addr.is_default && (
                    <span className="flex-shrink-0 text-[11px] font-semibold text-primary-active bg-primary-5 px-2 py-0.5 rounded-full">
                      기본 배송지
                    </span>
                  )}
                </div>
                <div className="flex items-center flex-shrink-0 -mr-3 -my-2">
                  {!addr.is_default && (
                    <button
                      type="button"
                      onClick={() => setDefaultMutation.mutate(addr.id)}
                      disabled={setDefaultMutation.isPending}
                      className="min-h-11 px-2 inline-flex items-center gap-1 text-xs text-text-secondary hover:text-primary-active transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Star className="w-4 h-4" aria-hidden="true" /> 기본으로 설정
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`${addr.label} 배송지 삭제`}
                    onClick={() => setDeleteTarget(addr.id)}
                    className="w-11 h-11 flex items-center justify-center text-text-tertiary hover:text-danger transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <p className="text-sm text-text-secondary">{addr.recipient} · {addr.phone}</p>
              <p className="text-sm text-text-secondary mt-0.5 break-words">
                {addr.postal_code && `(${addr.postal_code}) `}{addr.address}
                {addr.address_detail && ` ${addr.address_detail}`}
              </p>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="배송지 삭제" size="sm">
        <p className="text-sm text-text-secondary mb-5">이 배송지를 삭제할까요? 이미 접수된 주문의 배송지는 바뀌지 않습니다.</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setDeleteTarget(null)}>취소</Button>
          <Button
            variant="danger"
            className="flex-1"
            onClick={() => {
              if (deleteTarget) deleteMutation.mutate(deleteTarget);
              setDeleteTarget(null);
            }}
          >
            삭제
          </Button>
        </div>
      </Modal>

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); setForm(EMPTY_FORM); }} title="배송지 추가">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="배송지 이름"
            placeholder="예: 집, 회사"
            required
            maxLength={30}
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
          />
          <Input
            label="받는 분"
            placeholder="이름"
            required
            autoComplete="name"
            value={form.recipient}
            onChange={(e) => setForm({ ...form, recipient: e.target.value })}
          />
          <Input
            label="연락처"
            placeholder="010-0000-0000"
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <Input
            label="우편번호 (선택)"
            placeholder="12345"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={5}
            value={form.postal_code}
            onChange={(e) => setForm({ ...form, postal_code: e.target.value })}
          />
          <Input
            label="주소"
            placeholder="도로명 주소"
            required
            autoComplete="address-line1"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <Input
            label="상세 주소 (선택)"
            placeholder="동/호수"
            autoComplete="address-line2"
            value={form.address_detail}
            onChange={(e) => setForm({ ...form, address_detail: e.target.value })}
          />
          <label className="flex items-center gap-2.5 min-h-11 text-sm text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
              className="w-5 h-5 flex-shrink-0 accent-[var(--color-primary)] cursor-pointer"
            />
            기본 배송지로 설정
          </label>
          <div className="flex gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => { setShowModal(false); setForm(EMPTY_FORM); }}
            >
              취소
            </Button>
            <Button type="submit" className="flex-1" isLoading={addMutation.isPending}>
              저장
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
