/**
 * 수입 주의 품목 자동 안내.
 *
 * 상품명(한국어 번역·중국어 원문)과 분류의 키워드만 보고 판단하는 참고용 안내다. 실제 통관 가능 여부는
 * 배송대행 파트너와 세관이 정하므로, 화면에서는 "~일 수 있습니다"로만 말하고 주문 자체를 막지는 않는다.
 * 구매할 수 없는 것으로 확인되면 담당자가 알리고 전액 환불한다 (이용약관·상담 AI 안내와 같은 내용).
 *
 * - blocked: 파트너가 취급하지 않는 품목 (배터리 제품, 드론, 식물, 이미테이션, 희귀·천연 제품 등)
 * - caution: 수입은 되지만 판매하려면 인증·신고가 필요할 수 있는 품목 (KC, 식품용 기구, 화장품 등)
 */

export type ImportNoticeLevel = 'blocked' | 'caution';

export interface ImportNotice {
  id: string;
  level: ImportNoticeLevel;
  title: string;
  body: string;
}

interface Rule extends ImportNotice {
  pattern: RegExp;
  /** 이 패턴에 걸리면 해당 규칙은 적용하지 않는다 (예: 배터리 '케이스') */
  except?: RegExp;
}

const RULES: Rule[] = [
  {
    id: 'battery',
    level: 'blocked',
    pattern: /배터리|건전지|리튬|충전식|보조\s?배터리|파워\s?뱅크|电池|锂电|充电宝|充电式|蓄电/i,
    except: /배터리\s?(케이스|커버|보관함|홀더|수납)|건전지\s?(케이스|보관함|수납)|电池(盒|收纳)/i,
    title: '배터리가 들어 있는 제품은 배송이 어렵습니다',
    body: '배터리(충전식·리튬 포함) 제품은 국제 운송 규정상 배송대행이 제한됩니다. 주문하시면 담당자가 확인하며, 배송할 수 없는 경우 전액 환불됩니다.',
  },
  {
    id: 'battery-maybe',
    level: 'caution',
    pattern: /블루투스|무선\s?(이어폰|헤드폰|헤드셋|스피커|마우스|키보드|청소기)|전동|스마트\s?워치|蓝牙|无线(耳机|音箱|鼠标|键盘)|电动/i,
    title: '배터리 내장 여부를 확인해 주세요',
    body: '무선·전동 제품은 배터리가 들어 있는 경우가 많습니다. 배터리 내장 제품은 배송이 제한될 수 있으니 상품 상세에서 확인해 주세요.',
  },
  {
    id: 'drone',
    level: 'blocked',
    pattern: /드론|无人机|航拍(机|器)|쿼드콥터/i,
    title: '드론은 구매대행이 불가합니다',
    body: '드론은 배송대행 제한 품목입니다. 주문하셔도 구매가 진행되지 않고 전액 환불됩니다.',
  },
  {
    id: 'plant',
    level: 'blocked',
    pattern: /생화|묘목|모종|씨앗|종자|구근|다육|살아\s?있는\s?식물|种子|花苗|树苗|球根|多肉|绿植|盆栽/i,
    except: /조화|인조|인공|가짜|모형|仿真|假花|人造/i,
    title: '식물·씨앗은 수입할 수 없습니다',
    body: '살아 있는 식물과 씨앗은 검역 대상이라 배송대행이 불가합니다.',
  },
  {
    id: 'fragile',
    level: 'caution',
    pattern: /유리|도자기|세라믹|사기\s?그릇|크리스탈|거울|액자|전구|조명\s?갓|화병|玻璃|陶瓷|水晶|镜子|花瓶|灯泡/i,
    except: /강화\s?유리\s?필름|유리\s?(세정|클리너|닦이)|보호\s?필름|钢化膜/i,
    title: '깨지기 쉬운 상품은 포장 보강을 권합니다',
    body: '유리·도자기처럼 깨지기 쉬운 상품은 운송 중 파손될 수 있습니다. 포장 보강이 필요하면 주문 후 상담으로 요청해 주세요. 추가 비용이 들 수 있습니다.',
  },
  {
    id: 'imitation',
    level: 'blocked',
    pattern: /이미테이션|레플리카|짝퉁|미러급|정품급|1\s?:\s?1\s?(퀄|품질)|高仿|原单|复刻|精仿|A货/i,
    title: '상표권 침해 의심 상품은 통관되지 않습니다',
    body: '브랜드 모조품(이미테이션)은 세관에서 폐기되며 환불되지 않을 수 있습니다. 주문 전 정품·자체 브랜드 여부를 확인해 주세요.',
  },
  {
    id: 'rare-natural',
    level: 'blocked',
    pattern: /상아|산호|거북\s?(등|껍질)|악어\s?가죽|뱀\s?가죽|모피|녹용|침향|야생\s?동물|象牙|珊瑚|玳瑁|鳄鱼皮|蛇皮|皮草|鹿茸|沉香/i,
    except: /인조|페이크|합성|에코|仿|人造/i,
    title: '희귀 동식물·천연 소재 제품은 수입이 제한됩니다',
    body: '멸종위기종 관련 제품과 일부 천연 소재 제품은 수입이 제한되어 배송대행이 불가할 수 있습니다.',
  },
  {
    id: 'ingredient',
    level: 'blocked',
    pattern: /영양제|건강\s?(기능\s?)?식품|보충제|다이어트\s?(약|보조제)|의약품|연고|파스|한약|保健品|药品|药膏|膏药|减肥药|中药/i,
    title: '성분 확인이 필요한 제품은 배송이 어렵습니다',
    body: '의약품·건강식품처럼 성분표로 확인해야 하는 제품은 성분을 확인할 수 없으면 배송대행이 불가합니다.',
  },
  {
    id: 'food',
    level: 'caution',
    pattern: /식품|간식|과자|사탕|젤리|초콜릿|음료|라면|소스|조미료|零食|糖果|饮料|调料|食品/i,
    except: /식품용|食品级|보관|용기|수납|모형|장난감|저울|포장/i,
    title: '식품은 수입신고 대상입니다',
    body: '판매용 식품은 수입식품 신고와 한글 표시가 필요합니다. 성분표를 확인할 수 없으면 배송이 제한될 수 있습니다.',
  },
  {
    id: 'cosmetic',
    level: 'caution',
    pattern: /화장품|스킨케어|세럼|에센스|마스크\s?팩|선크림|립스틱|파운데이션|향수|샴푸|바디\s?워시|化妆品|面膜|精华|口红|香水|洗发水|护肤/i,
    except: /파우치|정리함|수납|거울|브러쉬|용기|공병|케이스|收纳|空瓶|化妆(包|镜|刷)/i,
    title: '화장품은 판매 전 신고가 필요합니다',
    body: '화장품을 판매하려면 화장품책임판매업 등록과 성분 확인이 필요합니다. 성분표를 확인할 수 없으면 배송이 제한될 수 있습니다.',
  },
  {
    id: 'kc-electric',
    level: 'caution',
    pattern: /충전기|어댑터|멀티탭|전원\s?코드|전기\s?(히터|장판|담요|포트|주전자|밥솥|그릴)|히터|드라이기|고데기|가습기|선풍기|전구|LED\s?(조명|등|스탠드)|充电器|适配器|插座|电热|吹风机|加湿器|风扇|灯泡/i,
    title: 'KC 전기용품 안전인증 대상일 수 있습니다',
    body: '전기를 쓰는 제품을 국내에서 판매하려면 KC 인증(전기용품 안전인증·전자파 적합등록)이 필요할 수 있습니다. 인증 없이 판매하면 처벌 대상입니다.',
  },
  {
    id: 'kc-kids',
    level: 'caution',
    pattern: /유아|아기|베이비|어린이|아동|키즈|장난감|완구|젖병|유모차|婴儿|宝宝|儿童|玩具|奶瓶/i,
    title: '어린이제품 KC 인증 대상일 수 있습니다',
    body: '만 13세 이하가 쓰는 제품을 판매하려면 어린이제품 안전인증(KC)이 필요합니다.',
  },
  {
    id: 'food-contact',
    level: 'caution',
    pattern: /텀블러|보온병|물병|도시락|식기|그릇|접시|수저|젓가락|컵|머그|냄비|프라이팬|도마|밀폐\s?용기|保温杯|水杯|餐具|饭盒|碗|盘子|筷子|锅|砧板|保鲜盒/i,
    except: /컵\s?홀더|컵\s?받침|杯(垫|套)/i,
    title: '식품에 닿는 제품은 수입식품 신고 대상입니다',
    body: '식기·텀블러처럼 음식에 닿는 기구·용기를 판매하려면 식약처 수입신고(정밀검사)가 필요할 수 있습니다.',
  },
];

/**
 * 상품에 해당하는 수입 주의 안내. blocked 가 먼저 온다.
 * 같은 주제(배터리)의 blocked 와 caution 이 함께 걸리면 blocked 만 남긴다.
 */
export function getImportNotices(product: { title?: string | null; title_zh?: string | null; category?: string | null }): ImportNotice[] {
  const text = [product.title, product.title_zh, product.category].filter(Boolean).join(' ');
  if (!text.trim()) return [];
  const hits = RULES.filter((rule) => rule.pattern.test(text) && !(rule.except && rule.except.test(text)));
  const hasBattery = hits.some((h) => h.id === 'battery');
  return hits
    .filter((h) => !(hasBattery && h.id === 'battery-maybe'))
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'blocked' ? -1 : 1))
    .map(({ id, level, title, body }) => ({ id, level, title, body }));
}

/** 관리자 주문서 내보내기용 한 줄 요약 (없으면 빈 문자열) */
export function summarizeImportNotices(title: string): string {
  return getImportNotices({ title })
    .map((n) => `${n.level === 'blocked' ? '[불가 가능]' : '[확인]'} ${n.title}`)
    .join(' / ');
}

/** 고객 안내 문구 (약관·가이드·상담 AI 공용) — 파트너의 구매 불가 기준 */
export const PARTNER_PROHIBITED_SUMMARY =
  '이미테이션(상표권 침해 상품), 성분표를 확인할 수 없는 상품, 살아 있는 식물·씨앗, 희귀 동식물·천연 소재 제품, 배터리 제품, 드론 등 세관법상 제한되는 물품';
