/**
 * 다섯 도우미의 프롬프트와 답의 꼴(JSON 스키마).
 * 스키마는 구조화 출력 규칙대로 모든 필드를 required, additionalProperties:false 로 둔다.
 */

const BOOK = `이 책은 EBS «위대한 수업» 강연을 바탕으로 한 교양서입니다. 한 꼭지가 책 한 쪽이고, 꼭지는 «물음 → 그림 → 답» 순서입니다.
쪽마다 제목은 없고, 물음(보통 한두 단락, 물음표로 끝나는 경우가 많음)이 그림 위에, 답(여러 단락)이 그림 아래에 놓입니다.
판형이 작아(약 128×188mm) 한 쪽에 들어가는 글이 많지 않습니다. 본문은 존댓말 «-습니다» 체를 기본으로 합니다.`

const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const str = { type: 'string' }
const strEnum = (values: string[]) => ({ type: 'string', enum: values })

/* ------------------------------------------------ 1. 원고 나누기 */

export const SPLIT_SYSTEM = `${BOOK}

편집자가 원고를 덩어리(단락·그림)로 잘라 번호를 붙여 줍니다. 덩어리마다 다음을 정하세요.
- role: "q"(물음), "a"(답), "drop"(책 본문이 아닌 것 — 꼭지 번호만 있는 줄, 장 제목, 편집자 메모, 강연 진행 멘트 등)
- start: 이 덩어리에서 새 꼭지가 시작되면 true
규칙
- 그림 덩어리의 role 은 "q" 로 두세요(그림은 따로 처리합니다). 그림은 보통 꼭지마다 하나이고 물음 다음에 옵니다.
- 꼭지의 첫 덩어리(대개 물음)에만 start=true. 첫 번째 덩어리는 늘 start=true.
- 덩어리를 합치거나 고치지 말고, 모든 번호에 대해 하나씩 답하세요.
- 글자를 바꾸지 않습니다. 판단만 합니다.`

export const SPLIT_SCHEMA = obj({
  items: {
    type: 'array',
    items: obj({ index: { type: 'integer' }, role: strEnum(['q', 'a', 'drop']), start: { type: 'boolean' } }),
  },
})
export interface SplitOut {
  items: { index: number; role: 'q' | 'a' | 'drop'; start: boolean }[]
}

/* ------------------------------------------------ 2. 넘침 줄이기 */

export const SHORTEN_SYSTEM = `${BOOK}

한 쪽에 글이 넘칩니다. 뜻과 말투, 강연자의 핵심 주장과 예시는 살리고 군더더기만 덜어 목표 글자 수 안으로 줄이세요.
- 답을 주로 줄이고, 물음은 꼭 필요할 때만 조금 다듬습니다.
- 단락 나눔은 줄바꿈(\\n) 하나로 표시합니다. 단락 수를 줄여도 됩니다.
- 사실·숫자·인용은 바꾸지 마세요. 새 내용을 보태지 마세요.
- note 에는 무엇을 덜어 냈는지 한두 문장으로 적습니다.`

export const SHORTEN_SCHEMA = obj({ question: str, answer: str, note: str })
export interface ShortenOut {
  question: string
  answer: string
  note: string
}

/* ------------------------------------------------ 3. 쪽 검토 */

const ISSUE_KINDS = ['맞춤법', '띄어쓰기', '문장', '흐름', '사실', '표기', '문체']

export const REVIEW_SYSTEM = `${BOOK}

한 쪽(꼭지)을 교정·검토합니다. 다음을 짚으세요.
- 맞춤법·띄어쓰기(표준 국어 규정), 어색하거나 너무 긴 문장, 문체가 «-습니다» 에서 벗어난 곳
- 물음과 답이 맞물리는지(답이 물음에 실제로 답하는지) — 문제가 있으면 kind "흐름"
- 확인이 필요한 사실·숫자·인용 — kind "사실", 무엇을 확인해야 하는지 reason 에
각 지적은
- field: "question" | "answer" | "caption"
- quote: 원문에서 그대로 옮긴 고칠 대목(짧게, 원문과 한 글자도 다르지 않게)
- suggestion: 그 대목을 바꿀 글 (흐름·사실처럼 바로 바꿀 글이 없으면 빈 문자열)
- reason: 왜 고치는지 한 문장
문제가 없으면 issues 를 빈 배열로 두고 summary 에 그렇다고 적으세요. 지나친 취향 교정은 하지 마세요.`

export const REVIEW_SCHEMA = obj({
  summary: str,
  issues: {
    type: 'array',
    items: obj({ field: strEnum(['question', 'answer', 'caption']), kind: strEnum(ISSUE_KINDS), quote: str, suggestion: str, reason: str }),
  },
})
export interface Issue {
  field: 'question' | 'answer' | 'caption'
  kind: string
  quote: string
  suggestion: string
  reason: string
}
export interface ReviewOut {
  summary: string
  issues: Issue[]
}

/* ------------------------------------------------ 4. 부 전체 점검 */

export const CHECK_SYSTEM = `${BOOK}

한 부(또는 첫머리)의 꼭지 전체를 읽고 «꼭지끼리» 어긋나는 것을 찾습니다. 한 쪽 안의 맞춤법은 보지 않아도 됩니다.
- 표기 흔들림: 같은 말을 다르게 적은 곳 (인공지능/AI, 외래어·인명 표기, 숫자·단위 표기 등) — terms 에 묶어 권하는 표기를 적고, 고칠 대목은 issues 에
- 문체 흔들림: «-습니다» 와 «-다» 가 섞임, 존댓말 수준이 다름
- 중복: 같은 설명이나 예시가 여러 꼭지에 되풀이됨
- 흐름: 꼭지 순서가 어색하거나 앞에서 설명하지 않은 개념을 먼저 씀
각 지적은
- folio: 쪽 번호 (사용자 메시지의 [n쪽])
- field: "question" | "answer"
- quote: 그 쪽 원문에서 그대로 옮긴 대목(짧게, 한 글자도 다르지 않게)
- suggestion: 바꿀 글 (바로 바꿀 글이 없으면 빈 문자열)
- reason: 한 문장
summary 에는 이 부 전체에 대한 총평을 서너 문장으로.`

export const CHECK_SCHEMA = obj({
  summary: str,
  terms: { type: 'array', items: obj({ variants: { type: 'array', items: str }, recommend: str }) },
  issues: {
    type: 'array',
    items: obj({
      folio: { type: 'integer' },
      field: strEnum(['question', 'answer']),
      kind: strEnum(['표기', '문체', '중복', '흐름']),
      quote: str,
      suggestion: str,
      reason: str,
    }),
  },
})
export interface CheckIssue extends Omit<Issue, 'field'> {
  folio: number
  field: 'question' | 'answer'
}
export interface CheckOut {
  summary: string
  terms: { variants: string[]; recommend: string }[]
  issues: CheckIssue[]
}

/* ------------------------------------------------ 5. 그림 설명 */

export const CAPTION_SYSTEM = `${BOOK}

쪽의 그림에 붙일 짧은 설명(캡션) 후보를 셋 만드세요.
- 그림에 실제로 보이는 것과 이 쪽의 물음·답에 맞게. 보이지 않는 것을 지어내지 마세요.
- 각 30자 안팎, 마침표 없이. 하나는 담백한 묘사, 하나는 물음과 이어지는 것, 하나는 자유롭게.`

export const CAPTION_SCHEMA = obj({ captions: { type: 'array', items: str } })
export interface CaptionOut {
  captions: string[]
}

/* ------------------------------------------------ 6. PDF 불러오기 */

export const PDF_SYSTEM = `${BOOK}

편집자가 기존 원고 PDF 의 몇 쪽을 보냅니다. 쪽마다 [쪽 번호], 그 쪽을 찍은 그림, 그리고 PDF 에서 뽑은 글자 층(있으면)이 옵니다.
이것을 이 책의 꼭지(물음 · 그림 · 답)로 옮겨 적으세요.

옮기는 법
- 글자는 글자 층에서 그대로 가져옵니다(글자 층이 비었거나 깨졌으면 그림을 읽어 옮깁니다). 낱말을 고치거나 요약하지 않습니다.
- 글자 층은 줄 끝마다 끊겨 있습니다. 한 단락 안의 줄바꿈은 이어 붙이고(한글은 띄어쓰기를 살려서), 단락과 단락 사이만 줄바꿈 하나(\\n)로 나눕니다.
- 물음: 꼭지를 여는 물음(대개 물음표로 끝나는 짧은 글). 답: 그 뒤의 본문.
- 그림 설명(caption): 그림에 붙은 짧은 설명(예: "그림 3. …", 그림 바로 밑의 작은 글). 답에 넣지 않습니다. 없으면 빈 글.
- 넣지 않는 것: 머리글 · 쪽 번호 · 장/부 제목 · 차례 · 판권 · 빈 쪽 · 편집 메모.
- 그림이 있으면 has_image=true, image_page 에 그 그림이 있는 [쪽 번호], x0 y0 x1 y1 에 그 쪽 그림 안에서 그림만 둘러싼 상자(왼쪽 위가 0,0 오른쪽 아래가 1000,1000 인 비율). 그림 설명 글은 상자에 넣지 않습니다. 그림이 없으면 has_image=false, 숫자는 모두 0.
- 꼭지마다 그림은 하나입니다. 한 꼭지에 그림이 여럿이면 가장 큰 것 하나만.
- 이 묶음의 첫 글이 앞 묶음의 마지막 꼭지에서 이어지는 것이면(아래 <앞 묶음 끝> 참고) 첫 꼭지에 continues=true 를 주고 이어지는 글만 담습니다. 나머지는 모두 continues=false.
- 꼭지가 하나도 없는 쪽들이면 빈 배열을 돌려줍니다.`

export const PDF_SCHEMA = obj({
  pages: {
    type: 'array',
    items: obj({
      continues: { type: 'boolean' },
      question: str,
      answer: str,
      caption: str,
      has_image: { type: 'boolean' },
      image_page: { type: 'integer' },
      x0: { type: 'integer' },
      y0: { type: 'integer' },
      x1: { type: 'integer' },
      y1: { type: 'integer' },
    }),
  },
})
export interface PdfPageOut {
  continues: boolean
  question: string
  answer: string
  caption: string
  has_image: boolean
  image_page: number
  x0: number
  y0: number
  x1: number
  y1: number
}
export interface PdfOut {
  pages: PdfPageOut[]
}
