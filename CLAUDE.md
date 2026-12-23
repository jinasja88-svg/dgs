# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**딸깍소싱(Ddalkkak Sourcing)** — A Next.js full-stack platform for sourcing Chinese products via the 1688 (Alibaba) wholesale marketplace. Users search 1688 by keyword or image, browse products with KRW pricing, and submit sourcing orders. Admins manage orders and monitor API usage.

## Commands

```bash
npm run dev      # Start development server (localhost:3000)
npm run build    # Production build
npm run lint     # ESLint check
```

No test runner is configured.

## Architecture

### Tech Stack
- **Next.js 16** (App Router) + React 19 + TypeScript 5
- **Tailwind CSS 4** with `@tailwindcss/postcss`
- **Supabase** (Postgres + Auth + Storage) — project ref `bvntczzdjirqtpudfpae` (ap-southeast-1)
- **TanStack Query v5** for client-side data fetching
- Path alias: `@/*` → `src/*`

### Route Groups
The `src/app/` directory uses Next.js route groups (parentheses):

| Group | Routes |
|-------|--------|
| `(sourcing)` | `/shop`, `/shop/[productId]`, `/cart`, `/sourcing-orders`, `/wishlist`, `/detail-generator` |
| `(user)` | `/mypage`, `/mypage/profile`, `/mypage/addresses`, `/mypage/orders`, `/mypage/reviews`, `/mypage/support-history` (chat + 1:1 inquiries + returns, `/api/cs/history`) |
| `(auth)` | `/login`, `/signup`, `/reset-password` |
| `(checkout)` | `/checkout/success` |
| `(info)` | `/about`, `/faq`, `/terms`, `/privacy`, `/contact`, `/notices` |
| `admin` | `/admin` (30-day usage overview on top), `/admin/activity/[type]` (who did what, when), `/admin/sourcing-orders`, `/admin/orders`, `/admin/users` (+ `/admin/users/[id]` per-account orders/searches/wishlist/AI usage + support history), `/admin/consultations` (all chat consultations, seen/unseen), `/admin/chat`, `/admin/api-monitor` |

Home (`/`) redirects to `/shop`.

### 1688 API Integration — TMAPI (`src/lib/tmapi/`)

All product data comes from **TMAPI** (`api.tmapi.io`), a paid third-party REST service wrapping the 1688 API:

- **`client.ts`** — `TmapiClient` class: `searchByKeyword`, `searchByImage`, `getItemDetail` (supports `language=ko` for Korean responses). 15s timeout, 2-retry exponential backoff, rate-limit handling.
- **`types.ts`** — TMAPI raw response types
- **`mapper.ts`** — Maps TMAPI responses to `SourcingProduct` domain model. Three mappers: `mapSearchItemToSourcingProduct`, `mapItemDetailToSourcingProduct`, `mapImageSearchItemToSourcingProduct`
- **`cache.ts`** — LRU cache (500 entries), TTL constants: `CACHE_TTL.SEARCH` (6h), `CACHE_TTL.DETAIL` (1h), `CACHE_TTL.DESCRIPTION` (24h), `CACHE_TTL.IMAGE_SEARCH` (1h), `CACHE_TTL.RATINGS` (24h), `CACHE_TTL.NOT_FOUND` (1h). TMAPI bills per call, so TTLs are long; on upstream failure routes serve the expired row (`getCached(key, { allowStale: true })`).
- **`errors.ts`** — `TmapiError`, `TmapiRateLimitError`, `TmapiAuthError`
- **`index.ts`** — Singleton `getTmapiClient()` (reads `TMAPI_API_TOKEN`), re-exports `tmapiCache` and `CACHE_TTL`

### Detail Page Generator (`/detail-generator`)

AI-powered Korean marketing page generator. Takes a 1688 product URL → fetches product data + raw HTML description → generates a 13-section high-conversion Korean copy.

- **`src/lib/llm-error.ts`** — `LLMError` base class shared by all LLM providers
- **`src/lib/gemini.ts`** — Google Gemini client (`generate13SectionContent`). Uses native JSON mode (`responseMimeType: 'application/json'`).
- **`src/lib/huggingface.ts`** — HF Serverless client (`Qwen/Qwen2.5-72B-Instruct` by default). Includes `extractJson()` to strip markdown fences from responses; retries up to 3× on JSON parse failure. 90s timeout.
- **`src/app/api/detail-generator/generate/route.ts`** — Selects provider via `LLM_PROVIDER` env var (default: `huggingface`). Set to `gemini` to use Gemini instead.
- **`src/components/detail-generator/`** — `DetailPagePreview` (13-section inline-editable preview), `ExportToolbar` (HTML copy + PNG download via html2canvas), `GenerationProgress`, `EditableText`
- **`src/app/api/sourcing/product-desc/[id]`** — Fetches raw HTML from 1688 `detail_url`, extracts `var offer_details={"content":"..."}`, proxies alicdn images through `/api/image-proxy`

The `Generated13SectionContent` type (in `src/types/index.ts`) defines the full 13-section structure: hero, pain, problem, solution, how_it_works, benefits, social_proof, target_filter, faq, final_cta, trust_text.

### Mobile App (Capacitor)

iOS/Android apps are a Capacitor 8 shell that loads the live site (`server.url` = `https://ddkksc.com`, override with `CAPACITOR_SERVER_URL`). App ID / URL scheme: `com.naturebalance.ddalkkak` (`src/lib/native-scheme.ts`). Native projects live in `ios/` and `android/` and are committed.

- **`src/lib/native-init.ts`** — runs once in the app: back button, status bar, offline toast, external links → system browser, OAuth deep-link return (`appUrlOpen`), push init.
- **OAuth in the app** — `login/page.tsx` opens the provider in the system browser (`skipBrowserRedirect`) with `redirectTo: com.naturebalance.ddalkkak://callback`; the listener then loads `/callback?code=...` in the WebView, where the PKCE verifier cookie lives. Apple login button is shown on iOS only.
- **Native sign-in sheets** — `src/lib/native-social-login.ts` (`@capgo/capacitor-social-login`) signs in without a browser window and exchanges the ID token with `supabase.auth.signInWithIdToken`. Apple on iOS always uses it; Google uses it only when `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID` (Android) and also `NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID` (iOS) are set. Older app builds without the plugin, and any failure, fall back to the system-browser flow above. The native Google clients live in the Firebase project `ddalkkak-5f773` (web client used as `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID`, Android clients created from the SHA-1s registered on the Firebase Android app — Play signing, upload and debug keys — and the iOS client whose reversed ID is a URL scheme in `Info.plist`); both the Firebase web and iOS client IDs are appended to Supabase's Google client ID list after the original web-login client, which must stay first. Kakao stays on the browser flow.
- **Push** — `src/lib/native-push.ts` (client registration), `/api/push/register`, `push_tokens` table (service role only), `src/lib/push.ts` (`sendPushToUser`: FCM v1 for Android, direct APNs for iOS). Order-status pushes are sent from `PATCH /api/admin/sourcing-orders/[id]`, which the admin order page uses.
- **Payment navigation** — `allowNavigation` is intentionally empty (hosts listed there also get native-bridge access on Android). The native `AppLinkPlugin` (iOS: `AppDelegate.swift`, Android: `AppLinkPlugin.java`) reads `plugins.AppLink.paymentHosts` (`PAYMENT_HOSTS` in `capacitor.config.ts`, suffix match, https only) and keeps those PG/card/easy-pay hosts in the WebView; every other external site opens in the system browser. It also hands card/easy-pay app schemes to the OS, but only when the page currently in the WebView is our site or a payment host. If a payment page escapes to the browser, add its host to `PAYMENT_HOSTS`, `npx cap sync`, rebuild; `CAPACITOR_ALLOW_ALL_NAVIGATION=true npx cap sync` restores allow-all. PortOne gets `appScheme` when native.
- **Account deletion** — `DELETE /api/account` (UI in `/mypage/profile`): removes personal data, soft-deletes the auth user, keeps order records (5-year legal retention).
- Commands: `npm run cap:fallback && npx cap sync`, then `npm run cap:ios` / `npm run cap:android`. Icons: edit `assets/icon-source.svg` → `assets/icon.png`. Splash: edit `assets/splash-source.html` (full-screen pink, logo, tagline), render it at 2732×2732 with headless Chrome → `assets/splash.png` + `splash-dark.png`. Then `npx @capacitor/assets generate --ios --android --splashBackgroundColor '#ff385c' --splashBackgroundColorDark '#ff385c'`. The Android 12+ system splash uses `drawable/splash_icon.xml` on `#FF385C` (styles.xml).

### Admin usage overview (`src/lib/admin/activity.ts`)

`/admin` starts with 30-day summary cards (members, logged-in members, searches, orders, wishlist, support, AI/image search) and 14-day bar charts; each number/bar links to `/admin/activity/[type]` (`?date=YYYY-MM-DD`, KST) with a per-member count and the full list (who — name, email, login provider, company from `profiles.business_info` — when, what). `/admin/users` and `/admin/users/[id]` use the same data. Everything is read server-side with the service role from data the app already keeps (`profiles`, auth `last_sign_in_at`/provider, `search_history`, `sourcing_wishlist_items`, `sourcing_orders`, `cs_*`, `user_api_usage_daily`) — no new tracking. Pages call `requireAdminPage()` (in addition to the proxy); there is no per-login history, only the last sign-in time.

### App loading screen (`src/components/BootSplash.tsx`, `src/lib/boot-splash.ts`)

In the app, the native splash is followed by an identical web overlay (`#boot-splash`, same layout in `--bs-u` = 1px of the 2732² splash image under aspect-fill) with a progress bar, which fades out when the first screen is ready (`/shop`: first product page loaded → `markPageReady()`; other routes immediately; 6 s timeout; CSS failsafe at 9 s). An inline head script (with the CSP nonce) sets `html.native-app` + `html.boot-splash-on` before the first paint, so browsers never see the overlay; `native-init.ts` hides the native splash with no fade while the overlay is up and keeps the status bar pink/light until it is gone. If `assets/splash-source.html` changes, change the overlay CSS in `globals.css` and the subset font `public/fonts/boot-splash-*.woff2` (only the splash text glyphs) with it.

### 1:1 상담 AI (`src/lib/support-ai/`)

The support chat (`SupportChatWidget` → `/api/chat`, admin side `/admin/chat` → `/api/admin/chat`, tables `cs_chat_conversations` / `cs_chat_messages`) is answered first by Claude.

- After a customer message is saved, `/api/chat` runs `runSupportAiReply()` in `after()`. It sends the fixed site guide (`knowledge.ts`), published `cs_faqs`, and that customer's recent orders/returns (`context.ts`, no `admin_note`) and gets JSON `{reply, needs_admin, admin_summary}` back; the reply is stored with `sender = 'ai'`.
- `needs_admin` (refund/cancel after payment, defects, payment errors, exceptions, requests for a human, anything it can't answer) sets `cs_chat_conversations.needs_admin` and pushes only to admin accounts via `sendPushToAdmins()` (`profiles.role = 'admin'`, their app tokens), linking `/admin/chat?c=<id>`. One push per escalation until an admin replies or clicks 확인 완료.
- Seen/unseen: `cs_chat_conversations.admin_seen_at` (set when an admin opens or replies to the conversation, or toggles it in `/admin/consultations`); unseen = `last_message_at > admin_seen_at`, so any new customer or AI message makes it unseen again. `/api/admin/chat` returns `seen` per conversation and `summary.unseen`, sorted unseen → needs_admin → latest; the admin nav shows the unseen count (`useAdminUnseenCount`). `last_sender` / `message_count` are kept by the `cs_chat_touch` trigger.
- An admin reply clears `needs_admin` and pauses the AI in that conversation for 1 h (`ai_paused_until`); admins can also turn AI off per conversation (`ai_enabled`). While AI is off/paused, the first unread customer message pushes admins instead.
- Claude calls go through `src/lib/claude.ts` (shared with translation): keys `CLAUDE123` → `CLAUDE321` → `ANTHROPIC_API_KEY` with cooldown rotation, server-side refusal fallback (not sent to Haiku, which rejects it). Model per message from `router.ts` (rule-based, no extra call): Haiku 5.5 for general guidance/order status, Sonnet 5.6 for refunds/cancellations, defects, payment or delivery problems, complaints, requests for a human, already-escalated or long/repeated conversations and prompt-injection attempts; a failed Haiku answer is retried on Sonnet. Override with `SUPPORT_AI_FAST_MODEL` / `SUPPORT_AI_SMART_MODEL`, or `SUPPORT_AI_MODEL` to force one model. Each call logs `[support-ai] ... model=... route=...`. Budgets: `SUPPORT_AI_DAILY_LIMIT` (default 500/day site-wide) and `SUPPORT_AI_USER_DAILY_LIMIT` (default 40/day per user); over budget or on failure the customer gets a hand-off message and admins are pushed.
- The guide must not reveal the fee rate or margin (UI policy in `pricing.ts`). When shipping/return/fee policy changes, update `knowledge.ts` together with the terms page.

### 배송대행 파트너 연동 — 동백인터내셔널 (`src/lib/fulfillment.ts`)

중국 내 구매·검수·국제운송·통관은 배송대행 파트너(동백인터내셔널)가 한다. **API 연동은 없다** (파트너 답변: 엑셀 파일·관리자 페이지 입력·카카오톡/이메일 주문서만 가능, API는 별도 협의). 그래서 관리자가 주문서를 내보내고 단계를 직접 갱신한다.

- **단계** — DB `status`(6가지)는 그대로이고, `purchasing`/`shipping` 안의 세부 단계가 `sourcing_orders.fulfillment_stage`: `cn_ordered → cn_shipped → warehouse_in → quote_sent → quote_paid → packed` (purchasing), `departed → customs → kr_delivery` (shipping). 이름·설명·상태 매핑·관리자 선택지(`PROGRESS_OPTIONS`, 값은 `status` 또는 `status:stage`)는 모두 `fulfillment.ts`에 있고, 변경 이력은 `stage_history`(jsonb)에 쌓인다.
- **결제는 두 번** — (1) 주문 시 상품 금액 + 국내 배송비 (`paymentId` = 주문번호). (2) 물류센터 입고·검수 뒤 관리자가 `intl_shipping_fee`를 넣고 단계를 `quote_sent`로 저장하면 고객 주문 상세에 결제 카드가 뜬다 (`paymentId` = `주문번호-INTL`, `intlPaymentId()`). `/api/checkout/confirm`과 포트원 웹훅 모두 `confirmIntlPayment()`(`src/lib/intl-payment.ts`)로 금액을 견적과 대조해 `quote_paid`로 넘기고 관리자에게 푸시한다. 결제 뒤에는 견적 금액을 못 바꾼다. 견적 후 30일(`INTL_QUOTE_PAYMENT_DAYS`, 파트너의 미결제 보관 기한) 안내가 화면·상담 AI에 나온다. 국제운송비 결제는 `ORDERS_PAUSED`와 무관하게 열려 있다.
- **관리자** — `/admin/sourcing-orders`: 할 일 요약, 주문서 내보내기(`POST /api/admin/sourcing-orders/export` — 기본은 동백 엑셀대량등록 기본양식과 같은 28개 열의 `.xlsx`(`src/lib/partner/order-sheet.ts`, `src/lib/xlsx-lite.ts`; 통관품목 번호는 `src/lib/partner/customs-items.ts`의 파트너 목록에서 상품명으로 추정, 부가서비스 코드·사업자통관·수동결제 고정, 내보낸 주문에 `exported_at`), `format: 'csv'`는 통관 주의·추정 통관품목이 들어간 내부 확인용 CSV), 주문별 단계·중국 트래킹·파트너 주문서 번호·무게·검수 결과·견적·국내 운송장 입력(`PATCH /api/admin/sourcing-orders/[id]`, 단계가 바뀌면 `getOrderStagePush`로 고객 푸시). 새 주문이 결제되면 관리자에게 푸시가 간다.
- **고객 안내** — 품절·가격 변동·옵션 변경처럼 고객 확인이 필요하면 관리자가 주문 모달의 "고객 안내"(`customer_notice`, 기본 문구 `CUSTOMER_NOTICE_TEMPLATES`)를 저장한다. 주문 상세 위쪽에 표시되고 푸시가 가며, 상담 AI 맥락에도 들어간다. 국내 운송장 번호를 바꿔 저장해도 푸시가 간다(대형·여러 상자는 출고 뒤 번호가 한 번 바뀔 수 있음). 고객용 주문 API는 `toCustomerOrder()`로 `admin_note`·파트너 주문서 번호·결제 키를 뺀다.
- **요율표 견적** — `intl_shipping_rates`(배송 방식별 "이 무게까지 얼마" 구간, service role 전용, `20261224020000_intl_shipping_rates.sql`)에 동백 배송비용안내(중국 해운(인천)/항공, 부가세 포함 금액, 100kg까지 0.5kg 단위)가 들어 있다(2026-12-23 기준). 관리자가 `/admin/sourcing-orders`의 "국제운송비 요율표"에서 `무게, 금액` 줄로 고칠 수 있다(`GET/PUT /api/admin/shipping-rates`). 주문 모달에서 측정 무게와 상자 크기를 넣으면 `src/lib/intl-rates.ts`가 요율표 금액에 파트너 할증료 표(해운 무게 4kg 초과, 항공 무게 2kg 이상, 세 변의 합 80cm 초과 — 부피 무게 환산은 쓰지 않는다)와 사업자통관 수수료 22,000원(`BUSINESS_CUSTOMS_FEE`)을 더해 "이 금액 넣기"로 견적 칸에 넣는다. 구매 수수료·부가 서비스·관부가세는 포함되지 않는다.
- **주문 옵션** — 체크아웃의 "포장 · 보험"에서 포장 보강(`packing_reinforce`), 운송 보험(`insurance_requested`), 물류센터 요청사항(`request_note`)을 받는다(`20261224030000_order_partner_options.sql`). 주문 상세·관리자 모달·주문서 요청사항 열에 나오고, 비용은 관리자가 국제운송비 견적에 더한다.
- **파손 보상** — 파트너는 유료 보험 가입 건이나 포장 보강 부가 서비스를 쓴 건만 운송사에 보상을 청구한다. `import-rules.ts`의 `fragile` 규칙이 유리·도자기 등에 포장 보강 안내를 붙이고 주문서 요청사항 열에 적는다.
- **국내 택배사** — `domestic_carrier`(cj 기본 / kyungdong / daesin / other, `DOMESTIC_CARRIERS`). 파트너 공지 기준: 세 변 합 160cm↑·한 변 1m↑·20kg↑·마대/이형 포장은 경동·대신택배 착불, 한 변 3m↑은 용달. 관리자가 모달에서 고르면 주문 상세에 택배사 이름과 착불 안내가 나온다(배송 조회 링크는 CJ만). 배송지가 쿠팡 등 물류센터로 보이면(`isWarehouseAddress`) 체크아웃·관리자 모달·주문서에 정식 수입신고 안내가 붙는다.
- **파트너 사이트** — dongbag.co.kr의 요금표(`/Front/Page/DlvrMny_S.asp?sCenterSeq=5&sDlvrWayCd=2` 해운, `1` 항공)·엑셀 양식(`/Front/Acting/BulkExcel_W.asp`, 샘플·통관품목 목록·부가서비스 목록 내려받기)·이용안내는 회원 로그인 뒤에만 보인다. 요금이나 양식이 바뀌면 요율표, `intl-rates.ts`의 할증 표, `order-sheet.ts`, `customs-items.ts`를 고친다. 공지 글(`Bbs_V.asp?sBbCode=1&sBbsSeq=…`)만 공개.
- **고객 화면** — 체크아웃에서 국제 배송 방식(`shipping_method`: sea 7~15일 / air 2~5일 / lcl 대량 화물 — `20261224040000_shipping_method_lcl.sql`, 견적은 `quoteLcl()`이 상자 부피(CBM)로 계산, 요율표는 해운·항공만) 선택, 주문 상세의 `OrderProgress`(5단계 + 현재 세부 단계 + 이력), 국제운송비 결제 카드, 검수 결과, 국내 운송장 배송 조회, "같은 상품 다시 담기".
- **수입 주의 안내** — `src/lib/sourcing/import-rules.ts`: 상품명 키워드로 파트너 취급 불가 품목(배터리·드론·식물·이미테이션·희귀/천연·성분 미확인)과 인증·신고 대상(KC 전기/어린이, 식품용 기구, 식품, 화장품)을 상품 페이지·주문서·관리자 주문 모달·내보낸 주문서에 표시한다. 참고용 안내일 뿐 주문을 막지 않는다.
- **공급자 실적** — 주문 항목에 `seller_id`(번역 전 판매자명)·`seller_name`을 저장하고, `get_seller_stats` RPC(service role) → `/api/sourcing/seller-stats`가 배송 완료 3건 이상인 공급자만 상품 페이지에 실적을 보여 준다.
- **쿠팡 로켓그로스 입고** — 체크아웃의 "쿠팡 로켓그로스 입고"를 켜면 `sourcing_orders.rocket_growth`(`20261224050000_order_rocket_growth.sql`)와 상품별 `items[].rocket_barcode` / `rocket_label_name`(바코드 필수)이 저장된다. 일반 주문서 내보내기에서는 빠지고, 관리자 주문 모달의 "로켓 주문서 내려받기"(`format: 'rocket'`, 주문 1건 = 파일 1개, `buildRocketOrderSheet`)가 동백 로켓 엑셀대량등록 양식(24개 열)으로 만든다. 운송 요금은 일반 해운·항공과 같고, 라벨·포장·파렛트 등 로켓 부가서비스 비용(부가세 별도)은 관리자가 견적에 더한다. 바코드 파일·물류 부착 서류·박스 동봉 서류는 고객이 1:1 상담으로 보내고 관리자가 동백 등록 화면에서 첨부한다. 군포 3PL 보관·출고는 다루지 않는다.
- **물류센터 보관 후 나눠 받기** — 체크아웃의 "보관해 두고 나눠 받기"(`sourcing_orders.stock_hold`, 로켓그로스와 함께 못 씀)는 동백의 재고 등록 → 재고 출고신청 흐름이다(`src/lib/stock-release.ts`, `20261224060000_stock_hold_releases.sql`). 구매 주문서에 부가서비스 105(입고후 재고전환)가 붙고, 입고 뒤 관리자가 주문 모달의 "물류센터 보관" 상자(`StockHoldPanel`)에 상품별 재고번호(`items[].stock_no`, `PUT /api/admin/stock-releases`)를 적는다. 고객은 단계가 `warehouse_in` 이후일 때 주문 상세(`StockReleasePanel`)에서 수량·배송지·해운/항공을 정해 출고를 신청한다(`GET/POST/DELETE /api/sourcing/orders/[id]/releases`, 테이블 `stock_releases`는 service role 전용). 관리자가 출고분 운송비를 넣으면(`PATCH /api/admin/stock-releases/[id]`) 고객이 결제하고(`paymentId` = `주문번호-REL{순번}`, `confirmReleasePayment()` — `/api/checkout/confirm`과 웹훅 공용, `ORDERS_PAUSED`와 무관), 관리자가 "출고 신청서 내려받기"(`POST /api/admin/stock-releases/export`, 동백 재고 출고신청 17개 열, `buildReleaseSheet`)로 받은 파일을 동백에 올린 뒤 운송장을 넣는다. 이 중국 보관(`stock_location = 'cn'`) 주문은 주문 단위 국제운송비 견적(`intl_shipping_fee`)을 쓰지 않는다. 보관 장소를 한국 창고로 고르면(`stock_location = 'kr'`, `20261224070000_stock_hold_location.sql`, 군포 3PL) 일반 주문처럼 전체를 한 번 견적·결제해 들여오고, 단계 `kr_delivery`(= 한국 창고 입고)부터 고객이 국내 출고를 신청한다. 105 코드·재고번호는 쓰지 않고, 출고비(택배비·작업비·보관료)는 관리자가 신청마다 넣으며, 내보내기는 파트너 양식이 없어 국내 출고 요청서(`buildDomesticReleaseSheet`)를 카카오톡·이메일로 보낸다. 군포 보관료·출고 단가와 수취 주소 처리는 파트너와 협의한 값이 아직 없다.
- **파트너 비용** — 견적 계산기의 체크 상자로 구매 수수료(`PARTNER_PURCHASE_FEE_RATE`)를 견적에 넣을 수 있고, 도서산간은 `getRemoteFeeShortfall()`(`src/lib/shipping.ts`, 파트너 추가운임 표)이 주문 때 받은 할증과의 차액을 더한다. `/admin/settlement`에 월별 구매 수수료·제휴 환급 추정치가 나오고, 같은 카드의 "파트너 조건 수정"에서 구매 수수료율·환급율·제휴 적용 여부·B2B 협의 메모를 고친다(`partner_terms` 한 줄, service role 전용, `GET/PUT /api/admin/partner-terms`, 기본값 `DEFAULT_PARTNER_TERMS`). 견적 계산기의 구매 수수료도 이 값을 쓴다. B2B 협력 단가·정기 물량 조건은 파트너가 수치를 주면 여기에 넣는다(요율이 바뀌면 요율표도 함께). 같은 폼의 "한국 창고(군포) 보관 조건"(`kr_release_base_fee` 출고 기본 단가 → `StockHoldPanel` 출고비 칸 기본값, `kr_storage_notice` 고객 안내 문구 → 공개 `GET /api/sourcing/storage-info`로 체크아웃·`StockReleasePanel`에 표시, `kr_inbound_note` 관리자용 입고 메모; `20261224090000_partner_terms_kr_storage.sql`)도 파트너 수치를 받으면 넣는다.
- 파트너 조건(구매대행 수수료 등)은 고객 화면과 상담 AI에 노출하지 않는다. 파트너 정책이 바뀌면 `fulfillment.ts`, `import-rules.ts`, `support-ai/knowledge.ts`, 이용약관·가이드를 함께 고친다.

### Legacy: Direct MTOP Integration (`src/lib/ali1688/`)

Previously used for direct 1688 MTOP protocol calls via Squid proxy. Now replaced by TMAPI. Retained in case direct access is needed (image upload, product page scraping).

### Sourcing API Routes (`src/app/api/sourcing/`)

| Route | Purpose |
|-------|---------|
| `search` | Keyword search — calls TMAPI (20 items/page), caches 6 h. Cache key uses the upstream sort only; recommend/rating/repurchase re-sort the same cached page |
| `product/[id]` | Product detail — TMAPI with `language=ko`, caches 1 h (title already Korean) |
| `image-search` | Image URL search via TMAPI (login + per-user daily quota), caches 1 h |
| `orders` | GET list / POST create sourcing order (accepts `items[]` array for cart checkout) |
| `orders/[id]` | GET / PATCH single order (status, tracking, admin note, cancellation) |
| `reviews` | GET (by `?order_id=`) / POST — `sourcing_reviews` table; only allowed on `delivered` orders |
| `wishlist` | GET / POST / DELETE — `sourcing_wishlist_items` Supabase table |
| `search-history` | GET / POST / DELETE — `search_history` Supabase table |
| `categories` | Static category list for filter UI |
| `product-page/[id]` | HTML scaffold for product page preview |

`src/app/api/addresses/` — GET/POST shipping addresses; `addresses/[id]` — PATCH/DELETE. Table: `shipping_addresses`.

### Supabase Clients

Three separate clients for different contexts:

| File | Usage |
|------|-------|
| `src/lib/supabase.ts` | Browser/client components |
| `src/lib/supabase-server.ts` | Server Components (reads cookies) — `createServerSupabaseClient()` |
| `src/lib/supabase-admin.ts` | API routes needing service role (bypasses RLS) — `createAdminClient()` |

Use `createAdminClient()` only in API routes for privileged writes (e.g., `api_call_logs`).

### API Logging

`src/lib/api-logger.ts` wraps TMAPI calls and records to `api_call_logs` (service role only):

```ts
const result = await logApiCall('search', () => client.searchByKeyword(params));
```

### Proxy / middleware (`src/proxy.ts`)

- `/mypage`, `/checkout`, `/sourcing-orders`, `/coupang` → Redirect to `/login` if unauthenticated
- `/admin/*` → requires `profiles.role = 'admin'` (checked with the service role). Every `/api/admin/*` handler re-checks this itself. `ADMIN_EMAILS` is not used by the code.
- `/login`, `/signup`, `/reset-password` → Redirect to the safe `redirect` path (or `/mypage`) if already authenticated

### Abuse and cost guards

- **`src/lib/rate-limit.ts`** — `checkSourcingRateLimit(request)` (per-IP, in-memory, applied only on cache misses of the unauthenticated paid routes: search, product, ratings, product-desc) and `consumeDailyBudget` (atomic, DB-backed via the `consume_api_budget` RPC). Every TMAPI call goes through `logApiCall`, which charges the global daily TMAPI budget (`TMAPI_DAILY_LIMIT`). Routes turn `RateLimitError` into HTTP 429.
- **`src/lib/usage-quota.ts`** — per-user daily quota for image search and detail generation (atomic `consume_user_quota` RPC).
- **Order pricing** — `src/lib/sourcing/order-pricing.ts` verifies each order line against the 1688 product: a real `sku_id` is required when the product has SKUs, quantity must meet `min_order`, and the unit price floor comes from `getUnitPrice()` in `src/lib/sourcing/pricing.ts` (SKU price, or quantity tier price when SKU prices are uniform). The product page and cart use the same function, so keep them in sync.
- **Ordering pause** — `src/lib/ordering.ts` `ORDERS_PAUSED` (on unless `NEXT_PUBLIC_ORDERS_PAUSED=false`, needs a redeploy): `POST /api/sourcing/orders` returns 403, the product/cart order buttons and the unpaid-order pay button show "주문 준비 중", `/checkout` shows a notice, and the support AI guide tells customers ordering is not open yet. Cart, wishlist and search keep working.
- **Payments** — `/api/checkout/confirm` and the PortOne webhook reject test-channel payments in production (`isAcceptedPortoneChannel`). Users can cancel only `pending` orders; paid orders go through support. Unpaid orders are resumed from `/sourcing-orders/[id]` via `payForOrder()` in `src/lib/checkout-payment.ts`.
- **Security headers** — static ones in `next.config.ts` (`X-Frame-Options`, `nosniff`, HSTS, referrer policy). The Content-Security-Policy is built per request in `src/proxy.ts` (`src/lib/csp.ts`): `script-src 'nonce-…' 'strict-dynamic'`, so only Next's own scripts and what they load (PortOne SDK, Daum postcode) run. Because the nonce changes per request, the root layout calls `await connection()` and **every page is dynamically rendered** — a statically prerendered page would have no nonce and all its scripts would be blocked. New third-party stylesheets/fonts must be added to `csp.ts`; inline `<script>` tags need the nonce from the `x-nonce`/CSP request header.
- **Coupang analysis** (`/coupang`, `/api/coupang/*`) requires login.
- **Missing products** — `getCachedItemDetail` remembers IDs TMAPI reports as nonexistent for 1 h (`tmapi:detail-miss:*`, `TmapiNotFoundError` → 404). TMAPI retries are charged to the daily budget in `TmapiClient.request`.

### Exchange Rate & Translation

- **`src/lib/exchange-rate.ts`** — Fetches CNY→KRW rate with 1-hour in-memory cache. Falls back to 208 KRW/CNY.
- **`src/lib/translation/`** — Korean↔Chinese machine translation via the Claude API (`translator.ts`, `@anthropic-ai/sdk`; model `claude-sonnet-5-6`, overridable by a `claude-*` `TRANSLATION_MODEL`). Keys are tried in order `CLAUDE123` → `CLAUDE321` → `ANTHROPIC_API_KEY`; a key hitting 429/billing/auth errors is put on cooldown and the next key is used. Pipeline: static lookup table (`lookup.ts`) → Supabase persistent cache (`cache.ts`, `translation_cache` table) → Claude API call. Failed translations (original text returned) are not cached. Daily call budget guarded by `translation_api_usage_daily` (`TRANSLATION_DAILY_LIMIT`). `translateProducts(products, { skipSkus: true })` translates product titles in the search route.
- **Translation prewarm** — `/api/admin/translation-prewarm` (GET/POST, cron `CRON_SECRET` or admin) pre-translates popular `search_history` keywords + default/category first pages into the permanent cache, using a **separate** `prewarm` budget (`TRANSLATION_PREWARM_DAILY_LIMIT`) via `runWithTranslationSource` (`AsyncLocalStorage`). Live search and prewarm share `runKeywordSearch()` in `src/lib/sourcing/search.ts` so cache keys never drift. Scheduled in `vercel.json`. See `docs/translation-prewarm.md`.

### Mobile shell conventions

- Bottom tabs (`mobileTabItems` in `src/lib/navigation.ts`): 검색 / 찜 / 장바구니 / 주문 / 마이. Seller tools and support links live in the hamburger menu and `/mypage`. Tabs are hidden on auth, checkout and product-detail routes (`shouldHideMobileTabs`), which then set `--mobile-bottom-nav-height: 0px`; pages with their own fixed bottom bar set `--mobile-action-bar-height` so `SupportChatWidget` floats above it.
- Overlays: drawers/menus use `z-[60]`, `Modal` uses `z-[70]` (tabs and chat are `z-50`), all padded with the safe-area variables.
- Inputs are forced to 16px below 768px in `globals.css` (prevents iOS focus zoom). Heading defaults live in `@layer base` so utility classes can override them.
- In the native app (`.native-app` on `<html>`, set by `native-init.ts`) the business footer is shown only on `/mypage` and `/about`.

### Client-Side State

| Utility | Key | Max | Notes |
|---------|-----|-----|-------|
| `src/lib/cart.ts` | `ddalkkak-cart` | 50 items | `addToCart`, `updateCartQty`, `removeFromCart`, `clearCart`, `getCartCount`. Dispatches `cart-updated` custom event on every mutation so `Header` badge stays in sync. Cart items keyed by `product_id + (sku_id \|\| '')`. |
| `src/lib/recently-viewed.ts` | `ddalkkak-recently-viewed` | 12 items | Auto-saved on product detail page visit. Shown on shop homepage when no search active. |
| Recent searches | `ddalkkak-recent-searches` | 10 terms | localStorage primary; `POST /api/sourcing/search-history` fire-and-forget on each search. |
| Wishlist | `ddalkkak-wishlist` | unlimited | localStorage for non-logged-in users. On login, localStorage items are auto-migrated to DB (`sourcing_wishlist_items`) and localStorage is cleared. |

### Shop Page — Infinite Scroll

`src/app/(sourcing)/shop/page.tsx` uses `useInfiniteQuery` (TanStack Query v5):
- Loads 20 products per page (TMAPI's maximum per call)
- `IntersectionObserver` on a sentinel element (300px before bottom) triggers `fetchNextPage()`
- `queryKey: ['sourcing-search', keyword, selectedCategory]` — changing either resets the list automatically

### Key Types (`src/types/index.ts` and `src/types/supabase.ts`)

- `SourcingProduct` — 1688 product with dual pricing (CNY + KRW), SKUs, seller info
- `SourcingOrder` — Import order (status: `pending|paid|purchasing|shipping|delivered|cancelled`, plus `fulfillment_stage` for the partner sub-steps)
- `SourcingCartItem` — Cart item: `product_id`, `title`, `image`, optional `sku_id`/`sku_name`, `quantity`, `price_cny`, `price_krw`
- `SourcingReview` — Post-delivery review: `order_id`, `rating` (1–5), optional `comment`
- `Profile` — User with `role: 'user'|'admin'`, subscription plan (`free|basic|pro`), and `preferred_categories?: string[]`
- `src/types/supabase.ts` — Auto-generated from live schema via `supabase gen types typescript --project-id bvntczzdjirqtpudfpae`. Regenerate after schema changes.

### UI Components

- `src/components/ui/` — Badge, Button, Input, Modal, Pagination, Skeleton, Breadcrumb
- `src/components/layout/` — Header, Footer, MobileMenu
- Utility: `cn()` from `src/lib/utils.ts` (classname merger)
- Status helpers: `getSourcingStatusLabel()`, `getOrderStatusLabel()` from `src/lib/utils.ts`

## Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY      # Required for api-logger and admin operations
TMAPI_API_TOKEN                # TMAPI (api.tmapi.io) subscription token
CLAUDE123                      # Primary Claude API key for sourcing translation
CLAUDE321                      # Fallback Claude API key (used when CLAUDE123 is rate-limited / out of credit)
TRANSLATION_MODEL              # Optional — claude-* model id, default claude-sonnet-5-6
TRANSLATION_DAILY_LIMIT        # Optional — default 1000 Claude translation calls/day, 0 disables, -1 unlimited
TRANSLATION_PREWARM_DAILY_LIMIT # Optional — default 1000 prewarm translation calls/day (separate budget from live)
TMAPI_DAILY_LIMIT              # Optional — default 2000 TMAPI calls/day across the whole site, -1 unlimited
NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID / NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID  # Optional — enable native Google sign-in in the app
NEXT_PUBLIC_ORDERS_PAUSED      # Optional — 'false' reopens ordering (default: paused until shipping is ready)
PORTONE_ALLOW_TEST_PAYMENTS    # Optional — 'true' lets test-channel payments confirm orders in production (default: rejected)
SUPPORT_AI_FAST_MODEL / SUPPORT_AI_SMART_MODEL / SUPPORT_AI_MODEL / SUPPORT_AI_DAILY_LIMIT / SUPPORT_AI_USER_DAILY_LIMIT  # Optional — support chat AI (defaults claude-haiku-5-5 / claude-sonnet-5-6 routed, MODEL forces one, 500, 40)
CRON_SECRET                    # Bearer secret for /api/admin/translation-prewarm cron/manual trigger
LLM_PROVIDER                   # huggingface (default) or gemini
HUGGINGFACE_API_TOKEN          # HF Serverless API token (hf_...)
GEMINI_API_KEY                 # Required only when LLM_PROVIDER=gemini
FCM_SERVICE_ACCOUNT_JSON       # Android push — Firebase service account JSON (raw or base64)
APNS_KEY_ID / APNS_TEAM_ID / APNS_PRIVATE_KEY  # iOS push — APNs auth key (.p8 contents)
APNS_ENV                       # Optional — 'sandbox' for Xcode dev builds, default production
EXCHANGE_RATE_API_KEY          # Optional — paid tier for exchange rates
ALI1688_HTTPS_PROXY            # Optional — legacy Squid proxy (not needed with TMAPI)
```

## Supabase Schema

Schema is managed via `supabase/` directory. Migrations are applied with:
```bash
supabase link --project-ref bvntczzdjirqtpudfpae --password <db-password>
supabase db push
```

Key tables beyond standard auth:

| Table | Notes |
|-------|-------|
| `profiles` | `role` column + `preferred_categories text[]` (added manually) |
| `sourcing_orders` | Order lifecycle (`rocket_growth` from `20261224050000_order_rocket_growth.sql`); `items jsonb[]` column holds per-product details. Partner fulfilment columns (`fulfillment_stage`, `stage_history`, `shipping_method`, `partner_order_no`, `cn_tracking_number`, `weight_kg`, `inspection_*`, `intl_shipping_fee`, `intl_quoted_at`, `intl_paid_at`, `intl_payment_key`, `exported_at`) come from `20261223000000_partner_fulfillment.sql`; `customer_notice`, `customer_notice_at` from `20261224000000_order_customer_notice.sql`; `domestic_carrier` from `20261224010000_order_domestic_carrier.sql` |
| `stock_releases` | 보관 주문의 출고 신청(순번·수량·배송지·견적·결제·운송장). RLS 정책 없음, service role 전용 |
| `sourcing_wishlist_items` | Per-user wishlist; synced from localStorage on login |
| `sourcing_reviews` | One review per order (UNIQUE on `order_id, user_id`); only insertable when order `status = 'delivered'` |
| `search_history` | Keyword search log per user |
| `shipping_addresses` | User delivery addresses with `is_default` flag |
| `api_call_logs` | deny-all RLS, service role only |
| `api_usage_daily` | Daily counters for site-wide paid-API budgets (service role only, written by `consume_api_budget`) |
| `cs_inquiries`, `cs_returns` | Users may select and insert their own rows only; status, refund amount and replies are written by the admin API |

New tables (`shipping_addresses`, `sourcing_reviews`) and `preferred_categories` column must be created manually in Supabase SQL Editor — they are **not** in the migrations directory.

After schema changes, regenerate TypeScript types:
```bash
supabase gen types typescript --project-id bvntczzdjirqtpudfpae 2>/dev/null > src/types/supabase.ts
```
