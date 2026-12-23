export interface Profile {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  avatar_url: string | null;
  role: 'user' | 'admin';
  subscription_plan: 'free' | 'basic' | 'pro';
  subscription_expires_at: string | null;
  preferred_categories?: string[];
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  created_at: string;
}

export interface Product {
  id: string;
  type: 'course' | 'software';
  title: string;
  slug: string;
  description: string | null;
  content_html: string | null;
  price: number;
  discount_price: number | null;
  thumbnail_url: string | null;
  category_id: string | null;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface CartItem {
  id: string;
  user_id: string;
  product_id: string;
  quantity: number;
  created_at: string;
  product?: Product;
}

export interface WishlistItem {
  id: string;
  user_id: string;
  product_id: string;
  created_at: string;
  product?: Product;
}

export interface Order {
  id: string;
  user_id: string;
  order_number: string;
  status: 'pending' | 'paid' | 'cancelled' | 'refunded';
  total_amount: number;
  payment_method: string | null;
  payment_key: string | null;
  shipping_address: ShippingAddress | null;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  price: number;
  product?: Product;
}

export interface Review {
  id: string;
  user_id: string;
  product_id: string;
  rating: number;
  content: string | null;
  created_at: string;
  updated_at: string;
  profile?: Profile;
  product?: Product;
}

export interface Notice {
  id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface ShippingAddress {
  name: string;
  phone: string;
  address: string;
  detail_address?: string;
  postal_code: string;
}

// Sourcing types
export interface SourcingProduct {
  product_id: string;
  title: string;
  title_zh?: string;
  price_cny: number;
  price_krw: number;
  price_cny_max?: number;
  origin_price_cny?: number;
  import_unit_label?: string;
  images: string[];
  skus: SourcingSku[];
  seller: SourcingSeller | null;
  stock: number;
  category?: string;
  min_order?: number;
  detail_url?: string;
  sale_count?: number;
  sales_90d?: number;
  sales_monthly?: number;
  repurchase_rate?: number;
  rating?: number;
  service_tags?: string[];
  service_labels?: string[];
  product_props?: Array<Record<string, string>>;
  /** 단위 무게(kg) — TMAPI delivery_info.unit_weight */
  weight_kg?: number;
  /** 사이즈/규격 — product_props 내 尺寸/规格/包装尺寸 등에서 추출(있을 때만) */
  dimensions?: string;
  tier_prices?: Array<{ begin_num: number; price_cny: number; price_krw: number }>;
  // ─ Phase 1: 신뢰 시그널 / 배지 ─
  badges?: SourcingBadge[];
  is_new?: boolean;
  ships_in_24h?: boolean;
  ships_in_48h?: boolean;
  is_1688_select?: boolean;
  is_super_factory?: boolean;
  free_shipping?: boolean;
  return_in_7d?: boolean;
  is_ad?: boolean;
}

export type SourcingBadgeTone = 'primary' | 'ink' | 'success' | 'muted';
export type SourcingBadgeType =
  | 'new_7d'
  | 'new_30d'
  | 'select_1688'
  | 'super_factory'
  | 'plus'
  | 'free_shipping'
  | 'return_7d'
  | 'bestseller';

export interface SourcingBadge {
  type: SourcingBadgeType;
  label: string;
  tone: SourcingBadgeTone;
}

export interface SourcingSku {
  sku_id: string;
  name: string;
  price_cny: number;
  price_krw: number;
  stock: number;
  image?: string;
  properties?: Record<string, string>;
}

export interface SourcingSeller {
  name: string;
  /** 번역 전 중국어 판매자명 */
  name_zh?: string;
  rating?: number;
  years?: number;
  location?: string;
  is_super_factory?: boolean;
  repurchase_rate?: number;
  sales_90d?: number;
  delivery_24h_rate?: number;
  delivery_48h_rate?: number;
  is_plus?: boolean;
}

export interface SourcingOrder {
  id: string;
  user_id: string;
  order_number: string;
  status: SourcingOrderStatus;
  items: SourcingOrderItem[];
  total_cny: number;
  total_krw: number;
  service_fee: number;
  shipping_fee: number;
  shipping_address: ShippingAddress | null;
  tracking_number: string | null;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
  payment_method?: string | null;
  business_info?: BusinessInfo | null;
  // 배송대행 파트너 진행 정보 (src/lib/fulfillment.ts)
  /** '구매 진행중'·'배송중' 안의 세부 단계 */
  fulfillment_stage?: string | null;
  stage_history?: Array<{ step: string; at: string }> | null;
  /** 국제 배송 방식: sea(해운) | air(항공) */
  shipping_method?: 'sea' | 'air' | 'lcl' | null;
  /** 쿠팡 로켓그로스 입고 대행 신청 */
  rocket_growth?: boolean | null;
  /** 물류센터 보관 후 나눠 받기 (출고 신청은 stock_releases) */
  stock_hold?: boolean | null;
  /** 보관 장소: cn 중국 물류센터 / kr 한국 창고(군포 3PL) */
  stock_location?: 'cn' | 'kr' | null;
  /** 파트너(배송대행) 주문서 번호 */
  partner_order_no?: string | null;
  /** 중국 내 택배 트래킹 번호 */
  cn_tracking_number?: string | null;
  weight_kg?: number | null;
  inspection_result?: 'ok' | 'issue' | null;
  inspection_note?: string | null;
  /** 국제운송·통관비 견적 (원). 입고·검수 뒤에 정해진다 */
  intl_shipping_fee?: number | null;
  intl_quoted_at?: string | null;
  intl_paid_at?: string | null;
  exported_at?: string | null;
  /** 관리자가 남긴 고객 안내 (품절·가격 변동·옵션 변경 등) */
  customer_notice?: string | null;
  customer_notice_at?: string | null;
  /** 고객이 주문할 때 고른 부가 서비스와 요청사항 */
  packing_reinforce?: boolean;
  insurance_requested?: boolean;
  request_note?: string | null;
  /** 통관 후 국내 택배사 (없으면 CJ대한통운) */
  domestic_carrier?: 'cj' | 'kyungdong' | 'daesin' | 'other' | null;
}

export type SourcingOrderStatus =
  | 'pending'
  | 'paid'
  | 'purchasing'
  | 'shipping'
  | 'delivered'
  | 'cancelled';

export interface SourcingOrderItem {
  product_id: string;
  title: string;
  image: string;
  sku_id?: string;
  sku_name?: string;
  quantity: number;
  price_cny: number;
  price_krw: number;
  /** 1688 판매자 (공급자 실적 집계용). seller_id 는 번역 전 판매자명 */
  seller_id?: string;
  seller_name?: string;
  /** 쿠팡 로켓그로스 입고 신청 시: 쿠팡 상품 바코드와 라벨에 찍을 상품명 */
  rocket_barcode?: string;
  rocket_label_name?: string;
  /** 보관 주문: 파트너 재고 등록 뒤에 받은 재고번호 (관리자 입력) */
  stock_no?: string;
}

/** B2B 결제 시 입력하는 주문자 사업자 정보 (필수) */
export interface BusinessInfo {
  company_name: string;        // 상호
  registration_number: string; // 사업자등록번호 (10자리)
  representative: string;      // 대표자명
  business_type: string;       // 업태
  business_item: string;       // 종목
  address: string;             // 사업장 주소
}

/** 약관 동의 스냅샷 */
export interface TermsAgreed {
  terms: boolean;    // 이용약관
  privacy: boolean;  // 개인정보 처리방침
  coupang: boolean;  // 쿠팡 로켓그로스 관련 안내
  agreed_at: string; // 동의 시각 ISO
}

export interface ExchangeRate {
  from_currency: string;
  to_currency: string;
  rate: number;
  fetched_at: string;
}

export interface SourcingCategory {
  id: string;
  name: string;
  name_zh: string;
  icon?: string;
}

export interface SourcingCartItem {
  product_id: string;
  title: string;
  image: string;
  sku_id?: string;
  sku_name?: string;
  quantity: number;
  price_cny: number;
  price_krw: number;
  min_order?: number;
  /** 수량 구간가가 단가에 적용되는 상품일 때만 담는다 — 장바구니에서 수량을 바꾸면 단가를 다시 계산 */
  tier_prices?: Array<{ begin_num: number; price_cny: number; price_krw: number }>;
}

export interface SourcingReview {
  id: string;
  order_id: string;
  user_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

// CS (Customer Service) types
export type CSInquiryCategory = 'order' | 'shipping' | 'return' | 'product' | 'payment' | 'other';
export type CSInquiryStatus   = 'open' | 'in_progress' | 'answered' | 'closed';
export type CSReturnType      = 'return' | 'exchange';
export type CSReturnReason    = 'defective' | 'wrong_item' | 'not_as_described' | 'changed_mind' | 'other';
export type CSReturnStatus    = 'requested' | 'reviewing' | 'approved' | 'rejected' | 'completed';

export interface CSInquiry {
  id: string;
  user_id: string;
  order_id?: string | null;
  category: CSInquiryCategory;
  title: string;
  content: string;
  status: CSInquiryStatus;
  admin_reply?: string | null;
  admin_replied_at?: string | null;
  created_at: string;
  updated_at: string;
  // joined fields
  profile?: Pick<Profile, 'id' | 'name' | 'email'>;
  order?: Pick<SourcingOrder, 'id' | 'order_number'>;
}

export interface CSReturn {
  id: string;
  user_id: string;
  order_id: string;
  return_type: CSReturnType;
  reason: CSReturnReason;
  detail: string;
  status: CSReturnStatus;
  refund_amount?: number | null;
  admin_note?: string | null;
  created_at: string;
  updated_at: string;
  // joined fields
  profile?: Pick<Profile, 'id' | 'name' | 'email'>;
  order?: Pick<SourcingOrder, 'id' | 'order_number'>;
}

export interface CSFAQ {
  id: string;
  category: string;
  question: string;
  answer: string;
  is_published: boolean;
  sort_order: number;
  created_at: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

// Coupang Analysis types
export type { CoupangProduct, DeliveryType, RocketSize, ProfitAnalysis, CoupangSortKey } from '@/lib/coupang/types';

export interface Generated13SectionContent {
  hero: {
    headline_options: string[];
    subheadline: string;
    urgency_badge: string;
    cta_text: string;
  };
  pain: {
    intro: string;
    pain_points: string[];
    emotional_hook: string;
  };
  problem: {
    hook: string;
    reasons: string[];
    reframe: string;
  };
  solution: {
    intro: string;
    one_liner: string;
    target_fit: string;
  };
  how_it_works: {
    steps: { title: string; description: string }[];
  };
  benefits: {
    items: { title: string; description: string }[];
  };
  social_proof: {
    headline: string;
    stats: string[];
    testimonials: { name: string; content: string; result: string }[];
  };
  target_filter: {
    recommended: string[];
    not_recommended: string[];
  };
  faq: { question: string; answer: string }[];
  final_cta: {
    headline: string;
    urgency: string;
    cta_text: string;
    closing: string;
  };
  trust_text: string;
}
