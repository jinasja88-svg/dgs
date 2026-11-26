/**
 * 다음(카카오) 우편번호 서비스 로더 — 도로명/지번 주소 검색.
 * 무료·무키. 스크립트를 1회 로드하고 화면 위 레이어에 검색창을 삽입한다.
 * (팝업 창 방식은 모바일 앱 웹뷰에서 열리지 않아 embed 방식을 쓴다.)
 */
const SCRIPT_SRC = 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';

interface DaumPostcodeData {
  zonecode: string;
  roadAddress: string;
  jibunAddress: string;
  address: string;
  buildingName: string;
  userSelectedType: 'R' | 'J';
}

interface DaumPostcodeConstructor {
  new (options: {
    oncomplete: (data: DaumPostcodeData) => void;
    width?: string;
    height?: string;
  }): { open: () => void; embed: (element: HTMLElement) => void };
}

declare global {
  interface Window {
    daum?: { Postcode?: DaumPostcodeConstructor };
  }
}

let loadingPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.daum?.Postcode) return Promise.resolve();
  if (loadingPromise) return loadingPromise;
  loadingPromise = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loadingPromise = null;
      reject(new Error('주소 검색 서비스를 불러오지 못했습니다.'));
    };
    document.head.appendChild(s);
  });
  return loadingPromise;
}

export interface PostcodeResult {
  zonecode: string; // 우편번호(5자리)
  address: string; // 도로명 주소 (없으면 지번)
  buildingName: string;
}

/** 우편번호 검색 레이어를 열고 선택 결과를 콜백으로 반환 */
export async function openPostcodeSearch(onComplete: (r: PostcodeResult) => void): Promise<void> {
  await loadScript();
  const Postcode = window.daum?.Postcode;
  if (!Postcode) throw new Error('주소 검색 서비스를 사용할 수 없습니다.');

  const overlay = document.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '주소 검색');
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;' +
    'padding:calc(env(safe-area-inset-top,0px) + 12px) 12px calc(env(safe-area-inset-bottom,0px) + 12px);';

  const panel = document.createElement('div');
  panel.style.cssText =
    'width:100%;max-width:480px;height:100%;max-height:600px;background:#fff;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;';

  const header = document.createElement('div');
  header.style.cssText =
    'display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #ddd;font-size:15px;font-weight:600;color:#222;';
  header.textContent = '주소 검색';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', '주소 검색 닫기');
  closeBtn.textContent = '닫기';
  closeBtn.style.cssText = 'font-size:14px;font-weight:500;color:#6a6a6a;padding:4px 8px;';
  header.appendChild(closeBtn);

  const body = document.createElement('div');
  body.style.cssText = 'flex:1;min-height:0;';

  panel.append(header, body);
  overlay.appendChild(panel);

  const prevOverflow = document.body.style.overflow;
  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    document.body.style.overflow = prevOverflow;
    overlay.remove();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener('keydown', onKeyDown);

  document.body.style.overflow = 'hidden';
  document.body.appendChild(overlay);

  new Postcode({
    oncomplete: (data) => {
      const base = data.userSelectedType === 'J' ? data.jibunAddress : data.roadAddress;
      onComplete({
        zonecode: data.zonecode,
        address: base || data.address,
        buildingName: data.buildingName || '',
      });
      close();
    },
    width: '100%',
    height: '100%',
  }).embed(body);
}
