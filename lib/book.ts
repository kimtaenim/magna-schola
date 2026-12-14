/**
 * 판형과 조판.
 *
 * 쪽 하나를 화면에서도, 인쇄(PDF)에서도, 워드에서도 같은 치수로 그린다.
 * 단위는 모두 mm · pt. CSS 가 mm 를 그대로 알아들으므로 화면 미리보기가 곧 인쇄본이다.
 */

export interface Layout {
  /** 판형 가로·세로 (mm) */
  width: number
  height: number
  /** 여백 (mm). 안쪽은 책등 쪽 */
  top: number
  bottom: number
  inner: number
  outer: number
  /** 본문 글자 크기 (pt) */
  fontSize: number
  /** 줄 간격 (배수) */
  lineHeight: number
  /** 첫 줄 들여쓰기 (글자 수) */
  indent: number
  /** 단락 사이 (줄의 몇 배) */
  paraGap: number
  /** 어절 단위로 줄을 바꾼다 (끄면 글자 단위 — 양끝 맞춤의 빈틈이 줄어든다) */
  keepAll: boolean
  /** 물음도 첫 줄을 들여쓴다 */
  questionIndent: boolean
  /** 물음을 굵게 */
  questionBold: boolean
  /** 물음 글자 크기 (pt). 0 이면 본문과 같게 */
  questionSize: number
  /** 글과 그림 사이 (mm) */
  imageGap: number
  /** 쪽 번호 */
  folio: boolean
  /** 쪽 아래 머리말(하단): 짝수 쪽엔 책 제목, 홀수 쪽엔 부 제목 — 쪽 번호와 함께 바깥쪽에 */
  runningFoot: boolean
  /** 짝수 쪽 아래에 들어갈 책 제목 */
  bookTitle: string
  /** 첫 꼭지의 쪽 번호 */
  firstFolio: number
  /** 부마다 앞에 부 제목 쪽을 넣는다 */
  openers: boolean
  /** 글꼴 이름(워드 내보내기용) */
  fontName: string
}

export interface Trim {
  key: string
  label: string
  width: number
  height: number
}

/** 신국판(152×225)보다 작은 판형들. 맨 앞이 기본. */
export const TRIMS: Trim[] = [
  { key: '46', label: '4×6판 128×188', width: 128, height: 188 },
  { key: 'b6', label: 'B6 128×182', width: 128, height: 182 },
  { key: '46b', label: '4×6판 변형 120×180', width: 120, height: 180 },
  { key: 'pocket', label: '문고판 110×170', width: 110, height: 170 },
  { key: 'a5', label: '국판(A5) 148×210', width: 148, height: 210 },
  { key: 'gukb', label: '국판 변형 140×205', width: 140, height: 205 },
]

export const DEFAULT_LAYOUT: Layout = {
  width: 128,
  height: 188,
  top: 20,
  bottom: 24,
  inner: 17,
  outer: 14,
  fontSize: 10,
  lineHeight: 1.75,
  indent: 1,
  paraGap: 0,
  keepAll: true,
  questionIndent: false,
  questionBold: true,
  questionSize: 0,
  imageGap: 5,
  folio: true,
  runningFoot: true,
  bookTitle: '위대한 수업',
  firstFolio: 1,
  openers: false,
  fontName: 'Noto Serif KR',
}

export function normalizeLayout(raw: unknown): Layout {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Layout>
  const out = { ...DEFAULT_LAYOUT }
  // 머리말이 생기기 전에 저장된 판형이 옛 기본 여백(위 16 · 아래 18)이면 새 기본 여백으로 넓힌다
  const legacy = !('bookTitle' in r) && r.top === 16 && r.bottom === 18
  for (const k of Object.keys(DEFAULT_LAYOUT) as (keyof Layout)[]) {
    if (legacy && (k === 'top' || k === 'bottom')) continue
    const v = r[k]
    if (v === undefined || v === null) continue
    if (typeof DEFAULT_LAYOUT[k] === 'number' && typeof v === 'number' && Number.isFinite(v)) {
      ;(out as Record<string, unknown>)[k] = v
    } else if (typeof DEFAULT_LAYOUT[k] === 'boolean' && typeof v === 'boolean') {
      ;(out as Record<string, unknown>)[k] = v
    } else if (typeof DEFAULT_LAYOUT[k] === 'string' && typeof v === 'string' && v.trim()) {
      ;(out as Record<string, unknown>)[k] = v.trim()
    }
  }
  return out
}

/**
 * 글을 단락으로. 한 줄이 한 단락이다 — 빈 줄은 버린다.
 * 줄 끝 공백도 버리지만 줄 안의 글은 한 글자도 바꾸지 않는다.
 */
export function paragraphs(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '')
}

/** 단락들을 다시 글로. */
export function joinParagraphs(paras: string[]): string {
  return paras.join('\n')
}

/** 쪽 번호를 매긴다. 부 제목 쪽을 넣으면 그만큼 밀린다. */
export function folioMap(
  parts: { id: string }[],
  pagesByPart: Record<string, { id: string }[]>,
  layout: Pick<Layout, 'firstFolio' | 'openers'>,
) {
  const map: Record<string, number> = {}
  const openers: Record<string, number> = {}
  let n = layout.firstFolio
  for (const part of parts) {
    if (layout.openers) {
      openers[part.id] = n
      n += 1
    }
    for (const p of pagesByPart[part.id] ?? []) {
      map[p.id] = n
      n += 1
    }
  }
  return { pages: map, openers }
}

/** 홀수 쪽은 오른쪽(안쪽 여백이 왼쪽), 짝수 쪽은 왼쪽. */
export function isRecto(folio: number) {
  return folio % 2 === 1
}

/** 앞뒤가 가장 가까운 정수가 아닌 소수 자리로 끼워 넣을 자리 */
export function between(before: number | null, after: number | null) {
  if (before !== null && after !== null) return (before + after) / 2
  if (before !== null) return before + 1000
  if (after !== null) return after - 1000
  return 1000
}

/** 파일 이름에 쓸 수 있게 */
export function safeName(s: string) {
  return (s || '책').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
}

export function pad3(n: number) {
  return String(n).padStart(3, '0')
}
