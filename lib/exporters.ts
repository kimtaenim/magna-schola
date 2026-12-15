/**
 * 내려받기 (브라우저에서 만든다 — 서버를 거치지 않는다).
 *
 *   워드(.docx)      판형·여백·글꼴·쪽 번호까지 맞춘 원고. 꼭지마다 한 쪽
 *   HTML             그림을 품은 파일 하나. 브라우저에서 열어 인쇄하면 같은 쪽이 나온다
 *   마크다운 묶음     book.md + images/ (zip)
 *   글(.txt)          물음·답만
 *   그림 묶음(zip)    쪽 번호를 이름으로 단 그림들
 *
 * PDF 는 /print 화면에서 브라우저 인쇄로 만든다 — 명조 글꼴과 줄바꿈이 화면과 똑같이 나온다.
 */
import { bookFont, folioMap, pad3, paragraphs, safeName, type Layout } from './book'
import { FIG_FIT_SCRIPT } from './fig-fit'
import { exifOrientation } from './img-dims'
import { fileUrl, type Page, type Part } from './types'

export interface BookData {
  title: string
  parts: Part[]
  pages: Page[]
  layout: Layout
}

interface Img {
  bytes: Uint8Array
  type: 'jpg' | 'png'
  ext: string
  w: number
  h: number
}

const cache = new Map<string, Promise<Img>>()

/** 그림을 가져온다. 워드가 못 읽는 꼴(webp 등)은 PNG 로 다시 그린다. */
export function getImage(id: string): Promise<Img> {
  let p = cache.get(id)
  if (!p) {
    p = (async () => {
      const blob = await (await fetch(fileUrl(id))).blob()
      const bitmap = await createImageBitmap(blob)
      const w = bitmap.width
      const h = bitmap.height
      const head = new Uint8Array(await blob.slice(0, 65536).arrayBuffer())
      // 방향 표시(EXIF)가 있는 JPEG 는 다시 그려 넣는다 — 워드는 그 표시를 무시해 그림이 눕는다
      if ((blob.type === 'image/jpeg' && exifOrientation(head) === 1) || blob.type === 'image/png') {
        bitmap.close()
        return {
          bytes: new Uint8Array(await blob.arrayBuffer()),
          type: blob.type === 'image/png' ? 'png' : 'jpg',
          ext: blob.type === 'image/png' ? 'png' : 'jpg',
          w,
          h,
        } as Img
      }
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      c.getContext('2d')!.drawImage(bitmap, 0, 0)
      bitmap.close()
      const png = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png'))
      return { bytes: new Uint8Array(await png.arrayBuffer()), type: 'png', ext: 'png', w, h } as Img
    })()
    cache.set(id, p)
  }
  return p
}

/** 부 차례대로, 그 안에서 꼭지 차례대로. 쪽 번호와 함께. */
export function ordered(data: BookData) {
  const byPart: Record<string, Page[]> = {}
  for (const p of data.pages) (byPart[p.part_id] ??= []).push(p)
  const folios = folioMap(data.parts, byPart, data.layout)
  return data.parts
    .map((part) => ({
      part,
      opener: folios.openers[part.id] ?? null,
      pages: (byPart[part.id] ?? []).map((p) => ({ page: p, folio: folios.pages[p.id] })),
    }))
    .filter((g) => g.pages.length > 0)
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/* ------------------------------------------------------------- 글(.txt) */

export function buildTxt(data: BookData): Blob {
  const out: string[] = []
  for (const g of ordered(data)) {
    out.push(`■ ${g.part.title}`, '')
    for (const { page, folio } of g.pages) {
      out.push(`[${folio}쪽]`)
      out.push(...paragraphs(page.question))
      if (page.image_id) out.push(`[그림${page.caption.trim() ? `: ${page.caption.trim()}` : ''}]`)
      out.push(...paragraphs(page.answer), '')
    }
  }
  return new Blob(['﻿' + out.join('\r\n')], { type: 'text/plain;charset=utf-8' })
}

/* -------------------------------------------------------- 마크다운 묶음 */

export async function buildMarkdownZip(data: BookData, onStep?: (s: string) => void): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const md: string[] = [`# ${data.title}`, '']
  for (const g of ordered(data)) {
    md.push(`## ${g.part.title}`, '')
    if (g.part.subtitle) md.push(`_${g.part.subtitle}_`, '')
    for (const { page, folio } of g.pages) {
      md.push(`<!-- ${folio}쪽 -->`, '')
      for (const t of paragraphs(page.question)) md.push(`**${t}**`, '')
      if (page.image_id) {
        onStep?.(`그림 ${folio}쪽`)
        const img = await getImage(page.image_id)
        const name = `images/${pad3(folio)}.${img.ext}`
        zip.file(name, img.bytes)
        md.push(`![${page.caption.trim()}](${name})`, '')
      }
      for (const t of paragraphs(page.answer)) md.push(t, '')
      md.push('---', '')
    }
  }
  zip.file('book.md', md.join('\n'))
  return zip.generateAsync({ type: 'blob' })
}

/* ------------------------------------------------------------ 그림 묶음 */

export async function buildImagesZip(data: BookData, onStep?: (s: string) => void): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const list: string[] = ['쪽\t파일\t설명\t물음 첫 줄']
  for (const g of ordered(data)) {
    for (const { page, folio } of g.pages) {
      if (!page.image_id) continue
      onStep?.(`그림 ${folio}쪽`)
      const img = await getImage(page.image_id)
      const name = `${pad3(folio)}쪽.${img.ext}`
      zip.file(name, img.bytes)
      list.push([folio, name, page.caption.trim(), page.question.split('\n')[0]].join('\t'))
    }
  }
  zip.file('목록.tsv', '﻿' + list.join('\r\n'))
  return zip.generateAsync({ type: 'blob' })
}

/* ---------------------------------------------------------------- HTML */

const pageCss = (l: Layout) => `
@page { size: ${l.width}mm ${l.height}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #e9eef6; }
body { font-family: '${bookFont(l.fontName).name}', 'Nanum Myeongjo', 'Batang', serif; }
.bp { position: relative; width: ${l.width}mm; height: ${l.height}mm; margin: 8mm auto; background: #fff;
  color: #141414; font-size: ${l.fontSize}pt; line-height: ${l.lineHeight}; word-break: ${l.keepAll ? 'keep-all' : 'normal'}; overflow-wrap: break-word;
  letter-spacing: ${l.tracking / 100}em; box-shadow: 0 1px 6px rgba(0,0,0,.15); overflow: hidden; }
.body { position: absolute; top: ${l.top}mm; bottom: ${l.bottom}mm; left: ${l.inner}mm; right: ${l.outer}mm;
  display: flex; flex-direction: column; overflow: hidden; }
.verso .body { left: ${l.outer}mm; right: ${l.inner}mm; }
.q, .a { flex: none; }
p { margin: 0; text-indent: ${l.indent}em; text-align: ${l.justify ? 'justify' : 'left'}; }
p + p { margin-top: ${l.paraGap * l.lineHeight}em; }
.q p { font-weight: ${l.questionBold ? 600 : 400}; text-indent: ${l.questionIndent ? l.indent : 0}em; ${l.questionSize > 0 ? `font-size: ${l.questionSize}pt;` : ''} }
.fig { position: relative; flex: 1 1 0%; min-height: 14mm; margin: ${l.imageGap}mm 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.fig.none { flex: 0 0 auto; min-height: 0; margin: ${l.imageGap / 2}mm 0; }
.fig img { display: block; flex: 0 1 auto; min-height: 0; width: auto; height: auto; object-fit: contain; }
.cap { flex: none; margin-top: 1.5mm; text-align: center; font-size: .78em; line-height: 1.45; color: #555; }
.folio { position: absolute; bottom: ${l.bottom * 0.42}mm; left: 0; right: 0; text-align: center; font-size: 7.5pt; line-height: 1; color: #555; }
.foot { position: absolute; bottom: ${l.bottom * 0.4}mm; left: ${l.inner}mm; right: ${l.outer}mm; display: flex; align-items: baseline; justify-content: flex-end; gap: 3.2mm; font-size: 7.5pt; line-height: 1; color: #444; white-space: nowrap; }
.verso .foot { left: ${l.outer}mm; right: ${l.inner}mm; justify-content: flex-start; }
.foot .t { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 7pt; letter-spacing: .03em; color: #777; }
.opener .body { justify-content: center; text-align: center; }
.opener h2 { font-size: 1.9em; font-weight: 600; line-height: 1.4; margin: 0; }
.opener .sub { margin-top: .8em; color: #555; text-indent: 0; text-align: center; }
@media print { html, body { background: #fff; } .bp { margin: 0; box-shadow: none; break-after: page; } .bp:last-child { break-after: auto; } }
`

async function dataUrl(id: string) {
  const img = await getImage(id)
  let s = ''
  const b = img.bytes
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return `data:image/${img.type === 'png' ? 'png' : 'jpeg'};base64,${btoa(s)}`
}

export async function buildHtml(data: BookData, onStep?: (s: string) => void): Promise<Blob> {
  const l = data.layout
  const out: string[] = []
  for (const g of ordered(data)) {
    if (g.opener !== null) {
      out.push(
        `<section class="bp opener ${g.opener % 2 ? 'recto' : 'verso'}"><div class="body"><h2>${esc(g.part.title)}</h2>${
          g.part.subtitle ? `<p class="sub">${esc(g.part.subtitle)}</p>` : ''
        }</div></section>`,
      )
    }
    for (const { page, folio } of g.pages) {
      let fig = '<div class="fig none"></div>'
      if (page.image_id) {
        onStep?.(`그림 ${folio}쪽`)
        const s = page.image_scale
        fig = `<div class="fig"><img data-scale="${s}" style="max-width:${s}%;max-height:${s}%" src="${await dataUrl(page.image_id)}" alt="${esc(
          page.caption,
        )}">${page.caption.trim() ? `<div class="cap">${esc(page.caption.trim())}</div>` : ''}</div>`
      }
      out.push(
        `<section class="bp ${folio % 2 ? 'recto' : 'verso'}" id="p${folio}"><div class="body"><div class="q">${paragraphs(page.question)
          .map((t) => `<p>${esc(t)}</p>`)
          .join('')}</div>${fig}<div class="a">${paragraphs(page.answer)
          .map((t) => `<p>${esc(t)}</p>`)
          .join('')}</div></div>${footHtml(l, folio, g.part.title)}</section>`,
      )
    }
  }
  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>${esc(data.title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=${bookFont(l.fontName).google}&display=swap" rel="stylesheet">
<style>${pageCss(l)}</style></head><body>
${out.join('\n')}
<script>${FIG_FIT_SCRIPT}</script>
</body></html>`
  return new Blob([html], { type: 'text/html;charset=utf-8' })
}

/* ------------------------------------------------------------ 워드 */

/** 쪽 아래 — 화면의 RunningFoot 과 같은 규칙 */
function footHtml(l: Layout, folio: number, chapter: string) {
  if (!l.runningFoot) return l.folio ? `<div class="folio">${folio}</div>` : ''
  const recto = folio % 2 === 1
  const title = recto ? chapter : l.bookTitle
  const n = l.folio ? `<span class="n">${folio}</span>` : ''
  const t = title ? `<span class="t">${esc(title)}</span>` : ''
  return `<div class="foot">${recto ? t + n : n + t}</div>`
}

const MM_TWIP = 1440 / 25.4
const MM_PX = 96 / 25.4

export async function buildDocx(data: BookData, onStep?: (s: string) => void): Promise<Blob> {
  const d = await import('docx')
  const l = data.layout
  const fontSize = Math.round(l.fontSize * 2) // half-points
  const qSize = l.questionSize > 0 ? Math.round(l.questionSize * 2) : fontSize
  const line = Math.round(l.lineHeight * 240)
  const areaW = l.width - l.inner - l.outer
  const areaH = l.height - l.top - l.bottom
  const firstLine = Math.round(l.indent * l.fontSize * 20) // twips (1pt = 20)
  const gapAfter = Math.round(l.paraGap * l.lineHeight * l.fontSize * 20)

  const para = (text: string, opts: { bold?: boolean; size?: number; pageBreak?: boolean; noIndent?: boolean }) =>
    new d.Paragraph({
      children: [new d.TextRun({ text, bold: opts.bold, size: opts.size ?? fontSize })],
      alignment: l.justify ? d.AlignmentType.JUSTIFIED : d.AlignmentType.LEFT,
      indent: { firstLine: opts.noIndent ? 0 : firstLine },
      spacing: { line, lineRule: d.LineRuleType.AUTO, after: gapAfter, before: 0 },
      pageBreakBefore: opts.pageBreak,
    })

  // 부마다 구역(section)을 나눈다 — 홀수 쪽 아래에 그 부의 제목을 넣으려고
  const groups: { title: string; children: InstanceType<typeof d.Paragraph>[] }[] = []
  let children: InstanceType<typeof d.Paragraph>[] = []
  let first = true
  for (const g of ordered(data)) {
    children = []
    groups.push({ title: g.part.title, children })
    first = true // 새 구역은 새 쪽에서 시작한다 — 따로 쪽 나눔을 넣지 않는다
    if (g.opener !== null) {
      children.push(
        new d.Paragraph({
          children: [new d.TextRun({ text: g.part.title, bold: true, size: fontSize * 2 })],
          alignment: d.AlignmentType.CENTER,
          spacing: { before: Math.round(areaH * 0.35 * MM_TWIP) },
          pageBreakBefore: !first,
        }),
      )
      if (g.part.subtitle)
        children.push(new d.Paragraph({ children: [new d.TextRun({ text: g.part.subtitle, size: fontSize })], alignment: d.AlignmentType.CENTER }))
      first = false
    }
    for (const { page, folio } of g.pages) {
      const q = paragraphs(page.question)
      const a = paragraphs(page.answer)
      let breakNext = !first
      const take = () => {
        const b = breakNext
        breakNext = false
        return b
      }
      q.forEach((t) => children.push(para(t, { bold: l.questionBold, size: qSize, pageBreak: take(), noIndent: !l.questionIndent })))
      if (page.image_id) {
        onStep?.(`그림 ${folio}쪽`)
        const img = await getImage(page.image_id)
        // 글 줄 수를 어림해 그림이 들어갈 높이를 잡는다
        const charsPerLine = Math.max(10, Math.floor(areaW / ((l.fontSize * 25.4) / 72)))
        const lines = [...q, ...a].reduce((n, t) => n + Math.ceil((t.length + l.indent) / charsPerLine), 0)
        const textH = (lines * l.fontSize * l.lineHeight * 25.4) / 72
        const maxH = Math.max(25, areaH - textH - l.imageGap * 2 - (page.caption.trim() ? 6 : 0) - 4) * (page.image_scale / 100)
        const maxW = areaW * (page.image_scale / 100)
        const k = Math.min(maxW / img.w, maxH / img.h)
        children.push(
          new d.Paragraph({
            alignment: d.AlignmentType.CENTER,
            spacing: { before: Math.round(l.imageGap * MM_TWIP), after: Math.round(l.imageGap * MM_TWIP) },
            pageBreakBefore: take(),
            children: [
              new d.ImageRun({
                type: img.type,
                data: img.bytes,
                transformation: { width: Math.round(img.w * k * MM_PX), height: Math.round(img.h * k * MM_PX) },
              }),
            ],
          }),
        )
        if (page.caption.trim())
          children.push(
            new d.Paragraph({
              alignment: d.AlignmentType.CENTER,
              children: [new d.TextRun({ text: page.caption.trim(), size: Math.round(fontSize * 0.8), color: '555555' })],
              spacing: { after: Math.round(l.imageGap * MM_TWIP) },
            }),
          )
      }
      a.forEach((t) => children.push(para(t, { pageBreak: take() })))
      if (breakNext) children.push(para('', { pageBreak: true }))
      first = false
    }
  }

  // 쪽 아래 — 화면과 같은 규칙: 홀수 쪽은 오른쪽 끝에 «부 제목  쪽», 짝수 쪽은 왼쪽 끝에 «쪽  책 제목»
  const num = () => new d.TextRun({ children: [d.PageNumber.CURRENT], size: 15 })
  const title = (t: string) => new d.TextRun({ text: t, size: 14, color: '777777' })
  const gap = () => new d.TextRun({ text: '\u2003', size: 15 })
  const footers = (chapter: string) => {
    if (!l.runningFoot) {
      if (!l.folio) return undefined
      const f = new d.Footer({ children: [new d.Paragraph({ alignment: d.AlignmentType.CENTER, children: [num()] })] })
      return { default: f, even: f }
    }
    const odd = [...(chapter ? [title(chapter)] : []), ...(chapter && l.folio ? [gap()] : []), ...(l.folio ? [num()] : [])]
    const even = [...(l.folio ? [num()] : []), ...(l.bookTitle && l.folio ? [gap()] : []), ...(l.bookTitle ? [title(l.bookTitle)] : [])]
    return {
      default: new d.Footer({ children: [new d.Paragraph({ alignment: d.AlignmentType.RIGHT, children: odd })] }),
      even: new d.Footer({ children: [new d.Paragraph({ alignment: d.AlignmentType.LEFT, children: even })] }),
    }
  }

  const doc = new d.Document({
    title: data.title,
    creator: 'magna schola',
    styles: {
      default: {
        document: { run: { font: { ascii: bookFont(l.fontName).word, eastAsia: bookFont(l.fontName).word, hAnsi: bookFont(l.fontName).word }, size: fontSize, characterSpacing: Math.round((l.tracking / 100) * l.fontSize * 20) } },
      },
    },
    evenAndOddHeaderAndFooters: true,
    sections: groups.map((grp, gi) => ({
        properties: {
          page: {
            size: { width: Math.round(l.width * MM_TWIP), height: Math.round(l.height * MM_TWIP) },
            margin: {
              top: Math.round(l.top * MM_TWIP),
              bottom: Math.round(l.bottom * MM_TWIP),
              left: Math.round(l.inner * MM_TWIP),
              right: Math.round(l.outer * MM_TWIP),
              footer: Math.round(l.bottom * 0.35 * MM_TWIP),
              header: 0,
            },
            // 쪽 번호는 첫 구역에서만 정하고, 다음 구역은 이어서 센다
            ...(gi === 0 ? { pageNumbers: { start: l.firstFolio } } : {}),
          },
        },
        footers: footers(grp.title),
        children: grp.children,
      })),
  })
  return d.Packer.toBlob(doc)
}

export function fileBase(data: BookData) {
  return safeName(data.title)
}
