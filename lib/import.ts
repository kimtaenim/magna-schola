/**
 * 원고 불러오기 — 붙여넣은 글이나 파일을 꼭지(물음·그림·답)로 가른다.
 *
 * 두 단계다.
 *   1. 글을 덩어리(단락 · 그림 · 가름줄)의 줄로 편다   → toBlocks / (워드는 브라우저에서 htmlToBlocks)
 *   2. 덩어리마다 «여기서 새 꼭지» · «물음/답» 을 어림한다 → assign
 * 어림은 틀릴 수 있으므로 미리보기에서 사람이 덩어리마다 바로잡는다. 그 뒤 toPages 로 꼭지가 된다.
 *
 * 어림하는 규칙
 *   - `---` `***` `===` 같은 가름줄, `#` 제목줄 → 새 꼭지
 *   - `물음:` `Q.` 로 시작 → 물음, `답:` `A.` 로 시작 → 답 (머리말은 떼어 낸다)
 *   - 위 표시가 없으면: 그림을 가운데 두고, 그림 앞의 «?» 로 끝나는 단락부터가 그 꼭지의 물음,
 *     그 앞은 앞 꼭지의 답. 그림이 하나도 없으면 «?» 로 끝나는 단락이 새 꼭지를 연다.
 *   - `[그림]` `[그림: 설명]` 은 그림 자리만 잡아 둔다(나중에 그림을 넣는다).
 */

export type Role = 'q' | 'a'

export type Block =
  | { kind: 'text'; text: string; label?: Role; heading?: boolean }
  | { kind: 'image'; src: string | null; name: string; caption?: string }
  | { kind: 'break' }

export interface Item {
  kind: 'text' | 'image'
  text: string
  /** 그림 주소. 아직 없는 자리 표시면 null */
  src: string | null
  name: string
  role: Role
  /** 이 덩어리에서 새 꼭지가 시작한다 */
  start: boolean
}

export interface DraftPage {
  question: string
  answer: string
  image: { src: string | null; name: string; caption: string } | null
}

const RULE = /^\s*([-*=_~·•])(\s*\1){2,}\s*$/
const HEADING = /^\s{0,3}#{1,6}\s+(.*)$/
const MD_IMAGE = /^\s*!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)\s*$/
const PLACEHOLDER = /^\s*[[［]\s*(?:그림|사진|이미지|삽화|도판)\s*(?:[:：]\s*([^\]］]*))?[\]］]\s*$/
const Q_LABEL = /^\s*(?:물음|질문|문|Q)\s*(?:\d+\s*)?[.:：)\]]\s*/i
const A_LABEL = /^\s*(?:답|대답|답변|A)\s*(?:\d+\s*)?[.:：)\]]\s*/i

/** «?» 로 끝나는가. 닫는 따옴표·괄호가 뒤에 붙어도 된다. */
export function isQuestion(text: string) {
  return /[?？][\s"'”’)\]」』〉》]*$/.test(text.trim())
}

/** 붙여넣은 글 · .md · .txt 를 덩어리로. */
export function toBlocks(text: string): Block[] {
  const out: Block[] = []
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) continue
    if (RULE.test(line)) {
      out.push({ kind: 'break' })
      continue
    }
    const img = line.match(MD_IMAGE)
    if (img) {
      out.push({ kind: 'image', src: img[2], name: img[1] || '그림', caption: img[1] || '' })
      continue
    }
    const ph = line.match(PLACEHOLDER)
    if (ph) {
      out.push({ kind: 'image', src: null, name: (ph[1] ?? '').trim() || '그림 자리', caption: (ph[1] ?? '').trim() })
      continue
    }
    const h = line.match(HEADING)
    if (h) {
      out.push({ kind: 'break' })
      if (h[1].trim()) out.push(labelled(h[1].trim(), true))
      continue
    }
    out.push(labelled(line))
  }
  return out
}

function labelled(text: string, heading = false): Block {
  if (Q_LABEL.test(text)) return { kind: 'text', text: text.replace(Q_LABEL, ''), label: 'q', heading }
  if (A_LABEL.test(text)) return { kind: 'text', text: text.replace(A_LABEL, ''), label: 'a', heading }
  return { kind: 'text', text, heading }
}

/** 덩어리마다 새 꼭지인지, 물음인지 답인지 어림한다. */
export function assign(blocks: Block[]): Item[] {
  const explicit = blocks.some((b) => b.kind === 'break' || (b.kind === 'text' && b.label))
  const items: Item[] = []
  const breakBefore: boolean[] = []
  let pendingBreak = false
  for (const b of blocks) {
    if (b.kind === 'break') {
      pendingBreak = true
      continue
    }
    items.push(
      b.kind === 'image'
        ? { kind: 'image', text: b.caption ?? '', src: b.src, name: b.name, role: 'q', start: false }
        : { kind: 'text', text: b.text, src: null, name: '', role: 'q', start: false },
    )
    breakBefore.push(pendingBreak)
    pendingBreak = false
  }
  if (items.length === 0) return items

  const labels = blocks.filter((b) => b.kind !== 'break').map((b) => (b.kind === 'text' ? b.label : undefined))

  if (explicit) {
    // 가름줄 · 머리말을 따른다
    let seenImage = false
    let seenAnswer = false
    let hasAny = false
    items.forEach((it, i) => {
      const label = labels[i]
      let start = breakBefore[i] || i === 0
      // 답이나 그림 뒤에 물음 머리말이 오면 새 꼭지
      if (!start && label === 'q' && (seenAnswer || seenImage)) start = true
      // 그림이 이미 있는 꼭지에 그림이 또 오면 새 꼭지
      if (!start && it.kind === 'image' && seenImage) start = true
      if (start) {
        seenImage = false
        seenAnswer = false
        hasAny = false
      }
      it.start = start
      if (it.kind === 'image') {
        seenImage = true
      } else if (label) {
        it.role = label
      } else {
        // 머리말 없는 단락: 그림 뒤거나 이미 답이 시작됐으면 답.
        // 그림도 머리말도 없는 꼭지에서는 첫 단락만 물음.
        it.role = seenImage || seenAnswer ? 'a' : hasAny && !hasImageAhead(items, i) ? 'a' : 'q'
      }
      if (it.kind === 'text' && it.role === 'a') seenAnswer = true
      hasAny = true
    })
    return items
  }

  const imageIdx = items.map((it, i) => (it.kind === 'image' ? i : -1)).filter((i) => i >= 0)

  if (imageIdx.length > 0) {
    // 그림을 가운데 두고 가른다
    let prev = -1
    for (const img of imageIdx) {
      const gap = []
      for (let i = prev + 1; i < img; i++) gap.push(i)
      let qFrom: number
      if (prev === -1) {
        qFrom = gap.length ? gap[0] : img
      } else if (gap.length === 0) {
        qFrom = img
      } else {
        // 그림 앞에서 거슬러 올라가며 마지막 «?» 단락을 찾고, 붙어 있는 «?» 단락까지 물음으로
        let j = -1
        for (let k = gap.length - 1; k >= 0; k--) {
          if (isQuestion(items[gap[k]].text)) {
            j = k
            break
          }
        }
        if (j === -1) j = gap.length - 1
        while (j > 0 && isQuestion(items[gap[j - 1]].text)) j--
        qFrom = gap[j]
      }
      for (const i of gap) items[i].role = i >= qFrom ? 'q' : 'a'
      items[qFrom].start = true
      prev = img
    }
    for (let i = prev + 1; i < items.length; i++) items[i].role = 'a'
    items[0].start = true
    return items
  }

  // 그림도 표시도 없다: «?» 단락이 꼭지를 연다
  let inQuestion = false
  items.forEach((it, i) => {
    if (isQuestion(it.text)) {
      if (!inQuestion && i > 0) it.start = true
      it.role = 'q'
      inQuestion = true
    } else if (i === 0) {
      it.role = 'q'
      inQuestion = true
    } else {
      it.role = 'a'
      inQuestion = false
    }
  })
  items[0].start = true
  return items
}

function hasImageAhead(items: Item[], i: number) {
  for (let k = i + 1; k < items.length && !items[k].start; k++) {
    if (items[k].kind === 'image') return true
  }
  return false
}

/** 덩어리 줄을 꼭지로 묶는다. */
export function toPages(items: Item[]): DraftPage[] {
  const pages: DraftPage[] = []
  let cur: { q: string[]; a: string[]; image: DraftPage['image'] } | null = null
  const flush = () => {
    if (cur && (cur.q.length || cur.a.length || cur.image)) {
      pages.push({ question: cur.q.join('\n'), answer: cur.a.join('\n'), image: cur.image })
    }
  }
  for (const it of items) {
    if (!cur || it.start || (it.kind === 'image' && cur.image)) {
      flush()
      cur = { q: [], a: [], image: null }
    }
    if (it.kind === 'image') {
      cur.image = { src: it.src, name: it.name, caption: it.text }
    } else if (it.text.trim()) {
      ;(it.role === 'q' ? cur.q : cur.a).push(it.text.trim())
    }
  }
  flush()
  return pages
}
