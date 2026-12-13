import { toBlocks, type Block } from './import'

/**
 * 워드(.docx)를 mammoth 로 HTML 로 바꾼 것을 덩어리로 (브라우저 전용 — DOMParser).
 * 단락 안에 박힌 그림은 단락을 갈라 그림 덩어리로 꺼낸다.
 */
export function htmlToBlocks(html: string): Block[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const out: Block[] = []

  const pushText = (raw: string, heading = false) => {
    for (const line of raw.split(/\n/)) {
      const t = line.replace(/\s+/g, ' ').trim()
      if (!t) continue
      // 가름줄·머리말·자리표시 규칙은 붙여넣기와 같게
      for (const b of toBlocks(t)) out.push(b.kind === 'text' ? { ...b, heading } : b)
    }
  }

  const walkInline = (el: Element, heading: boolean) => {
    let buf = ''
    el.childNodes.forEach((n) => {
      if (n.nodeType === Node.ELEMENT_NODE && (n as Element).tagName === 'IMG') {
        pushText(buf, heading)
        buf = ''
        const img = n as HTMLImageElement
        out.push({ kind: 'image', src: img.getAttribute('src'), name: img.getAttribute('alt') || '그림', caption: img.getAttribute('alt') || '' })
      } else if (n.nodeType === Node.ELEMENT_NODE && (n as Element).tagName === 'BR') {
        buf += '\n'
      } else if (n.nodeType === Node.ELEMENT_NODE && (n as Element).querySelector('img')) {
        pushText(buf, heading)
        buf = ''
        walkInline(n as Element, heading)
      } else {
        buf += n.textContent ?? ''
      }
    })
    pushText(buf, heading)
  }

  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const tag = child.tagName
      if (/^H[1-6]$/.test(tag)) {
        out.push({ kind: 'break' })
        walkInline(child, true)
      } else if (tag === 'HR') {
        out.push({ kind: 'break' })
      } else if (tag === 'P' || tag === 'LI') {
        walkInline(child, false)
      } else if (tag === 'IMG') {
        const img = child as HTMLImageElement
        out.push({ kind: 'image', src: img.getAttribute('src'), name: img.getAttribute('alt') || '그림', caption: img.getAttribute('alt') || '' })
      } else if (tag === 'TABLE') {
        child.querySelectorAll('tr').forEach((tr) => pushText(tr.textContent ?? ''))
      } else {
        walk(child)
      }
    }
  }
  walk(doc.body)
  return out
}
