'use client'

/**
 * PDF 를 브라우저에서 연다 — 쪽마다 그림(클로드가 읽을 것)과 글자 층을 뽑고,
 * 클로드가 짚어 준 자리에서 그림을 오려 낸다. 서버로는 줄인 쪽 그림과 글자만 간다.
 * 옛 폰 사파리도 열 수 있게 legacy 판을 쓴다.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'

export type Pdf = PDFDocumentProxy

export async function openPdf(file: File): Promise<Pdf> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString()
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
}

async function render(pdf: Pdf, no: number, maxWidth: number) {
  const page = await pdf.getPage(no)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(4, maxWidth / base.width) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: ctx, viewport }).promise
  page.cleanup()
  return canvas
}

/** 클로드가 읽을 쪽 그림 (base64 JPEG, 머리 없이) */
export async function pageImage(pdf: Pdf, no: number, maxWidth = 1100, quality = 0.72) {
  const canvas = await render(pdf, no, maxWidth)
  const b64 = canvas.toDataURL('image/jpeg', quality).split(',')[1]
  canvas.width = canvas.height = 0
  return b64
}

/** 쪽의 글자 층 — 스캔본이면 빈 글 */
export async function pageText(pdf: Pdf, no: number) {
  const page = await pdf.getPage(no)
  const tc = await page.getTextContent()
  let out = ''
  for (const it of tc.items) {
    if (!('str' in it)) continue
    out += it.str
    if (it.hasEOL) out += '\n'
  }
  return out.replace(/[ \t]+\n/g, '\n').trim()
}

/** 쪽에서 상자(0~1000 비율) 만큼 오려 낸 그림 (data URL) */
export async function cropImage(pdf: Pdf, no: number, box: { x0: number; y0: number; x1: number; y1: number }) {
  const canvas = await render(pdf, no, 2000)
  const W = canvas.width
  const H = canvas.height
  const pad = 6 // 0~1000 기준 — 가장자리가 잘리지 않게 조금 넉넉히
  const x0 = Math.max(0, Math.min(box.x0, box.x1) - pad)
  const y0 = Math.max(0, Math.min(box.y0, box.y1) - pad)
  const x1 = Math.min(1000, Math.max(box.x0, box.x1) + pad)
  const y1 = Math.min(1000, Math.max(box.y0, box.y1) + pad)
  const sx = Math.round((x0 / 1000) * W)
  const sy = Math.round((y0 / 1000) * H)
  const sw = Math.max(8, Math.round(((x1 - x0) / 1000) * W))
  const sh = Math.max(8, Math.round(((y1 - y0) / 1000) * H))
  const out = document.createElement('canvas')
  out.width = sw
  out.height = sh
  out.getContext('2d')!.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh)
  canvas.width = canvas.height = 0
  const url = out.toDataURL('image/jpeg', 0.9)
  out.width = out.height = 0
  return url
}
