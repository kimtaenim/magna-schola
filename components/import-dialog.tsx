'use client'

import { fillImages, importPages, type ImportPage } from '@/app/actions'
import { aiPdf, aiSplit, aiStatus } from '@/app/ai-actions'
import type { PdfPageOut } from '@/lib/ai-prompts'
import { htmlToBlocks } from '@/lib/html-blocks'
import { assign, toBlocks, toPages, type Block, type Item } from '@/lib/import'
import { srcToBlob, uploadImage } from '@/lib/image'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Page } from '@/lib/types'
import { useBook } from './book-context'

type Source = 'paste' | 'file' | 'pdf' | 'images'

const EXAMPLE = `인공지능은 도구일까요, 행위자일까요?
[그림]
인류가 만든 모든 도구는 스스로 결정하지 못했습니다. 인공지능은 다릅니다.
스스로 배우고, 스스로 결정하고, 새로운 생각을 만들어 냅니다.
---
두 번째 물음…
[그림: 그림 설명]
두 번째 답…`

/** 파일 이름을 사람 차례로 (그림2 가 그림10 보다 앞) */
const natural = (a: string, b: string) => a.localeCompare(b, 'ko', { numeric: true })

export function ImportDialog({ onClose: close }: { onClose: () => void }) {
  const book = useBook()
  const router = useRouter()
  const [source, setSource] = useState<Source>('paste')
  const [text, setText] = useState('')
  const [items, setItems] = useState<Item[] | null>(null)
  const [mode, setMode] = useState<'append' | 'replace'>('append')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [imgFiles, setImgFiles] = useState<File[]>([])
  const [imgMode, setImgMode] = useState<'fill' | 'new'>('fill')
  const [aiOn, setAiOn] = useState<boolean | null>(null)
  const [pdfFile, setPdfFile] = useState<File | null>(null)
  const [pdfPages, setPdfPages] = useState(0)
  const [range, setRange] = useState({ from: 1, to: 1 })
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    void aiStatus().then((r) => setAiOn(r.configured)).catch(() => setAiOn(false))
    return () => {
      alive.current = false
    }
  }, [])

  const pickPdf = async (f: File | undefined) => {
    setError(null)
    setPdfFile(null)
    if (!f) return
    setBusy('PDF 를 여는 중…')
    try {
      const { openPdf } = await import('@/lib/pdf')
      const pdf = await openPdf(f)
      setPdfPages(pdf.numPages)
      setRange({ from: 1, to: pdf.numPages })
      setPdfFile(f)
      void pdf.destroy()
    } catch {
      setError('PDF 를 열지 못했습니다. 암호가 걸렸거나 깨진 파일일 수 있습니다.')
    } finally {
      setBusy(null)
    }
  }

  /** PDF → 클로드 → 꼭지. 몇 쪽씩 묶어 셋까지 함께 보낸다. */
  const readPdf = async () => {
    if (!pdfFile) return
    const from = Math.max(1, Math.min(range.from, pdfPages))
    const to = Math.max(from, Math.min(range.to, pdfPages))
    setError(null)
    setBusy('PDF 쪽을 그리는 중…')
    const { openPdf, pageImage, pageText, cropImage } = await import('@/lib/pdf')
    let pdf: Awaited<ReturnType<typeof openPdf>> | null = null
    // 읽는 동안 폰 화면이 꺼져 멈추지 않게 (되는 브라우저에서만)
    let wake: { release: () => Promise<void> } | null = null
    try {
      wake = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null
    } catch {}
    try {
      pdf = await openPdf(pdfFile)
      const doc = pdf
      // 1. 쪽마다 그림과 글자 층 — 한 묶음은 4쪽 또는 2.4MB 까지 (서버 시간 한도 안에 끝나게) (서버가 받는 한도 안)
      type P = { no: number; text: string; image: string }
      const batches: P[][] = []
      let cur: P[] = []
      let size = 0
      for (let no = from; no <= to; no++) {
        if (!alive.current) return
        setBusy(`PDF 쪽을 그리는 중… ${no - from + 1}/${to - from + 1}`)
        const p = { no, text: await pageText(doc, no), image: await pageImage(doc, no) }
        const sz = p.image.length + p.text.length * 3
        if (cur.length && (cur.length >= 4 || size + sz > 2_400_000)) {
          batches.push(cur)
          cur = []
          size = 0
        }
        cur.push(p)
        size += sz
      }
      if (cur.length) batches.push(cur)

      // 2. 클로드에게 — 앞 묶음 끝은 글자 층으로 넘겨서 묶음끼리 기다리지 않는다
      const results: (PdfPageOut[] | null)[] = new Array(batches.length).fill(null)
      const failed: string[] = []
      let done = 0
      let next = 0
      const say = () => setBusy(`클로드가 읽는 중… ${done}/${batches.length} 묶음 (4쪽 묶음마다 30초~1분)`)
      say()
      const worker = async () => {
        while (next < batches.length) {
          const i = next++
          const b = batches[i]
          const prev = i > 0 ? batches[i - 1].at(-1)!.text.slice(-500) : ''
          const r = await aiPdf({ pages: b, prevTail: prev }).catch((e: unknown) => ({
            error: e instanceof Error ? e.message : '보내지 못했습니다',
          }))
          if ('error' in r) failed.push(`${b[0].no}–${b.at(-1)!.no}쪽: ${r.error}`)
          else results[i] = r.data.pages
          done++
          if (alive.current) say()
        }
      }
      await Promise.all([worker(), worker(), worker()])
      if (!alive.current) return
      if (results.every((r) => r === null)) {
        setError(failed[0] ?? '꼭지를 찾지 못했습니다.')
        return
      }

      // 3. 이어지는 꼭지를 붙이고, 그림을 오려 낸다
      const drafts: (PdfPageOut & { src: string | null })[] = []
      results.forEach((list, i) => {
        if (!list) return
        const nos = new Set(batches[i].map((p) => p.no))
        for (const d of list) {
          const okImg = d.has_image && nos.has(d.image_page) && Math.abs(d.x1 - d.x0) > 15 && Math.abs(d.y1 - d.y0) > 15
          const item = { ...d, has_image: okImg, src: null }
          const last = drafts.at(-1)
          if (d.continues && last) {
            last.question = [last.question, d.question].filter((x) => x.trim()).join('\n')
            last.answer = [last.answer, d.answer].filter((x) => x.trim()).join('\n')
            if (!last.has_image && okImg) Object.assign(last, { has_image: true, image_page: d.image_page, x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1, caption: d.caption })
          } else drafts.push(item)
        }
      })
      let k = 0
      for (const d of drafts) {
        if (!d.has_image) continue
        if (!alive.current) return
        setBusy(`그림을 오려 내는 중… ${++k}`)
        d.src = await cropImage(doc, d.image_page, d)
      }

      const next2: Item[] = []
      drafts.forEach((d, n) => {
        const start = next2.length
        const push = (it: Omit<Item, 'start'>) => next2.push({ ...it, start: next2.length === start })
        for (const t of d.question.split('\n')) if (t.trim()) push({ kind: 'text', text: t.trim(), src: null, name: '', role: 'q' })
        if (d.has_image && d.src) push({ kind: 'image', text: d.caption.trim(), src: d.src, name: `pdf-${d.image_page}-${n + 1}.jpg`, role: 'q' })
        for (const t of d.answer.split('\n')) if (t.trim()) push({ kind: 'text', text: t.trim(), src: null, name: '', role: 'a' })
      })
      if (next2.length === 0) {
        setError('이 쪽들에서 꼭지를 찾지 못했습니다. 쪽 범위를 확인해 주세요.')
        return
      }
      // 다 읽으면 미리보기를 거치지 않고 지금 부 끝에 바로 앉힌다 — 고치기는 쪽 화면에서.
      // 넣다가 실패하면 미리보기가 남아 «넣기» 로 다시 할 수 있다.
      setItems(next2)
      await commit(next2, 'append', failed.length ? ` 읽지 못한 쪽: ${failed.join(' / ')}` : '')
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'PDF 를 읽지 못했습니다.')
    } finally {
      void pdf?.destroy()
      void wake?.release().catch(() => {})
      if (alive.current) setBusy(null)
    }
  }

  /** 클로드가 원고를 읽고 물음 · 답 · 버릴 것 · 꼭지 나눔을 정한다 */
  const splitWithClaude = async () => {
    if (!items) return
    setBusy('클로드가 원고를 읽고 있습니다… (꼭지가 많으면 1~2분)')
    setError(null)
    try {
      const r = await aiSplit(items.map((it) => ({ kind: it.kind, text: it.kind === 'image' ? it.name : it.text })))
      if ('error' in r) {
        setError(r.error)
        return
      }
      const by = new Map(r.data.items.map((x) => [x.index, x]))
      const next: Item[] = []
      let pendingStart = false
      items.forEach((it, i) => {
        const d = by.get(i)
        if (!d) {
          next.push(it)
          return
        }
        if (d.role === 'drop' && it.kind === 'text') {
          pendingStart ||= d.start
          return
        }
        next.push({ ...it, role: it.kind === 'image' || d.role === 'drop' ? it.role : d.role, start: d.start || pendingStart })
        pendingStart = false
      })
      if (next.length) next[0] = { ...next[0], start: true }
      setItems(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : '클로드를 부르지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }

  const pages = useMemo(() => (items ? toPages(items) : []), [items])

  /** 읽는 중이거나 넣지 않은 미리보기가 있으면 한 번 묻고 닫는다 */
  const onClose = () => {
    if (busy && !confirm('아직 처리 중입니다. 닫으면 멈추고 지금까지 읽은 것은 버려집니다. 닫을까요?')) return
    if (!busy && items && !confirm('미리보기를 아직 넣지 않았습니다. 넣지 않고 닫을까요?')) return
    close()
  }

  const parseText = (t: string) => {
    const blocks = toBlocks(t)
    if (blocks.length === 0) {
      setError('넣을 글이 없습니다.')
      return
    }
    setError(null)
    setItems(assign(blocks))
  }

  const readFiles = async (files: File[]) => {
    setError(null)
    const imgs: Record<string, File> = {}
    // 파일과 함께 고른 그림들 — 마크다운의 ![](이름.png) 과 이름으로 맞춘다
    for (const f of files) if (f.type.startsWith('image/')) imgs[f.name.toLowerCase()] = f
    const docs = files.filter((f) => !f.type.startsWith('image/')).sort((a, b) => natural(a.name, b.name))
    // PDF 는 PDF 칸으로 넘긴다 — 클로드가 읽어 꼭지로 나눈다
    const pdf = docs.find((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')
    if (pdf) {
      setSource('pdf')
      void pickPdf(pdf)
      return
    }
    if (docs.length === 0) {
      setError('워드(.docx) · 마크다운(.md) · 글(.txt) 파일을 고르세요. 그림만 넣으려면 «그림 여러 장» 을 쓰세요.')
      return
    }
    setBusy('파일을 읽는 중…')
    try {
      const blocks: Block[] = []
      for (const f of docs) {
        if (blocks.length) blocks.push({ kind: 'break' })
        if (/\.docx$/i.test(f.name)) {
          const mammoth = await import('mammoth')
          const res = await mammoth.convertToHtml(
            { arrayBuffer: await f.arrayBuffer() },
            {
              convertImage: mammoth.images.imgElement(async (img) => ({
                src: `data:${img.contentType};base64,${await img.readAsBase64String()}`,
              })),
            },
          )
          blocks.push(...htmlToBlocks(res.value))
        } else if (/\.(md|markdown|txt|text)$/i.test(f.name) || f.type.startsWith('text/')) {
          blocks.push(...toBlocks(await f.text()))
        } else if (/\.(hwp|hwpx)$/i.test(f.name)) {
          throw new Error('한글(.hwp) 파일은 바로 읽지 못합니다. 한글에서 «다른 이름으로 저장 → 워드(.docx)» 로 바꿔 넣어 주세요.')
        } else {
          throw new Error(`${f.name} — 읽을 수 없는 파일입니다.`)
        }
      }
      // 마크다운 그림 주소를 함께 고른 그림 파일과 이름으로 맞춘다
      for (const b of blocks) {
        if (b.kind === 'image' && b.src && !/^(data:|https?:|\/)/.test(b.src)) {
          const base = decodeURIComponent(b.src.split('/').pop() ?? '').toLowerCase()
          b.src = imgs[base] ? URL.createObjectURL(imgs[base]) : null
        }
      }
      setItems(assign(blocks.filter((b) => b.kind !== 'text' || b.text.trim())))
    } catch (e) {
      setError(e instanceof Error ? e.message : '파일을 읽지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }

  /** 미리보기(또는 PDF 가 막 읽어 낸 덩어리)를 꼭지로 넣는다 */
  const commit = async (list: Item[] | null = items, how: 'append' | 'replace' = mode, extra = '') => {
    if (!list) return
    const pages = toPages(list)
    if (how === 'replace' && book.pages.length > 0) {
      if (!confirm(`«${book.part.title}» 의 꼭지 ${book.pages.length}개를 모두 지우고 새로 넣습니다. 되돌릴 수 없습니다.`)) return
    }
    setError(null)
    const out: ImportPage[] = []
    let n = 0
    const total = pages.filter((p) => p.image?.src).length
    try {
      await book.flush()
      for (const p of pages) {
        let image_id: string | null = null
        if (p.image?.src) {
          n++
          setBusy(`그림 올리는 중 ${n}/${total}`)
          const blob = await srcToBlob(p.image.src)
          const r = await uploadImage(blob, p.image.name || `그림${n}`)
          if ('error' in r) throw new Error(r.error)
          image_id = r.id
        }
        out.push({ question: p.question, answer: p.answer, image_id, caption: p.image?.caption ?? '' })
      }
      setBusy('꼭지 만드는 중…')
      // 한 번에 너무 크게 보내지 않게 나눠 보낸다
      const made: Page[] = []
      for (let i = 0; i < out.length; i += 60) {
        const r = await importPages(book.part.id, out.slice(i, i + 60), i === 0 ? how : 'append')
        made.push(...r.pages)
      }
      if (made.length === 0) throw new Error('꼭지가 만들어지지 않았습니다. 다시 해 보세요.')
      book.addImported(made, how === 'replace')
      book.setNotice(`«${book.part.title}» 에 ${made.length}꼭지를 넣었습니다.${extra}`)
      router.refresh()
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : '넣지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }

  const commitImages = async () => {
    if (imgFiles.length === 0) return
    setError(null)
    const ids: string[] = []
    try {
      await book.flush()
      for (const [i, f] of imgFiles.entries()) {
        setBusy(`그림 올리는 중 ${i + 1}/${imgFiles.length}`)
        const r = await uploadImage(f, f.name)
        if ('error' in r) throw new Error(`${f.name}: ${r.error}`)
        ids.push(r.id)
      }
      setBusy('꼭지에 넣는 중…')
      await fillImages(book.part.id, ids, imgMode)
      book.setNotice(`«${book.part.title}» 에 그림 ${ids.length}장을 넣었습니다.`)
      router.refresh()
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : '넣지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }

  const patchItem = (i: number, patch: Partial<Item>) => setItems((list) => list && list.map((it, k) => (k === i ? { ...it, ...patch } : it)))
  const emptyImageSlots = book.pages.filter((p) => !p.image_id).length

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-ink/30 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden bg-surface shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rule-double flex shrink-0 items-center gap-2 px-4 py-3">
          <h2 className="font-serif text-lg font-semibold">«{book.part.title}» 에 꼭지 불러오기</h2>
          <button onClick={onClose} className="ml-auto rounded px-2 text-lg text-muted hover:text-ink" aria-label="닫기">
            ×
          </button>
        </div>

        {/* 진행 · 오류는 위에 크게 — 폰에서 아래쪽 줄은 놓치기 쉽다 */}
        {(busy || error) && (
          <div
            role={error ? 'alert' : 'status'}
            className={`shrink-0 border-b px-4 py-2.5 text-sm leading-relaxed ${
              error ? 'border-warn/40 bg-warn/10 font-medium text-warn' : 'border-line bg-accent-soft text-accent-deep'
            }`}
          >
            {error ? `⚠ ${error}` : <span className="animate-pulse">{busy}</span>}
          </div>
        )}
        {!items ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="mb-3 flex flex-wrap gap-1">
              {(
                [
                  ['paste', '붙여넣기'],
                  ['file', '파일 (워드 · md · txt)'],
                  ['pdf', 'PDF'],
                  ['images', '그림 여러 장'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setSource(k)}
                  className={`rounded-md px-3 py-1 text-sm transition ${source === k ? 'bg-accent text-white' : 'text-muted hover:bg-wash'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {source === 'paste' && (
              <>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={14}
                  placeholder={EXAMPLE}
                  className="w-full rounded-lg border border-line bg-surface p-3 font-serif text-sm leading-relaxed outline-none focus:border-accent"
                />
                <Rules />
                <button
                  onClick={() => parseText(text)}
                  disabled={!text.trim()}
                  className="glaze mt-3 rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
                >
                  꼭지로 나눠 보기 →
                </button>
              </>
            )}

            {source === 'pdf' && (
              <>
                {aiOn === false && (
                  <div className="mb-3 rounded-xl border border-warn/40 bg-warn/5 p-3 text-sm leading-relaxed">
                    <p className="font-semibold text-warn">PDF 불러오기는 클로드 키가 있어야 합니다</p>
                    <p className="mt-1 text-muted">
                      베르셀 → 프로젝트 → Settings → Environment Variables 에 이름 <code className="text-ink">ANTHROPIC_API_KEY</code>, 값에
                      console.anthropic.com → API Keys 에서 만든 키를 넣고, Deployments 에서 Redeploy 하세요.
                    </p>
                    <p className="mt-1 text-muted">그동안에는 PDF 의 글을 복사해 «붙여넣기» 로 넣을 수 있습니다.</p>
                  </div>
                )}
                <label
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line-strong px-4 py-10 text-center transition hover:border-accent hover:bg-wash ${
                    aiOn === false ? 'pointer-events-none opacity-40' : ''
                  }`}
                >
                  <span className="text-sm font-medium text-accent">{pdfFile ? pdfFile.name : 'PDF 고르기'}</span>
                  <span className="mt-1 text-xs leading-relaxed text-muted">
                    {pdfFile
                      ? `${pdfPages}쪽 · 다른 파일을 고르려면 다시 누르세요`
                      : '기존 원고 PDF 를 클로드가 읽고 물음 · 그림 · 답으로 나눠 꼭지에 앉힙니다. 그림은 PDF 에서 오려 냅니다.'}
                  </span>
                  <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void pickPdf(e.target.files?.[0])} />
                </label>
                {pdfFile && (
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-muted">읽을 쪽</span>
                      <input
                        type="number"
                        min={1}
                        max={pdfPages}
                        value={range.from}
                        onChange={(e) => setRange((r) => ({ ...r, from: Number(e.target.value) || 1 }))}
                        className="w-20 rounded-md border border-line bg-surface px-2 py-1"
                      />
                      <span>–</span>
                      <input
                        type="number"
                        min={1}
                        max={pdfPages}
                        value={range.to}
                        onChange={(e) => setRange((r) => ({ ...r, to: Number(e.target.value) || 1 }))}
                        className="w-20 rounded-md border border-line bg-surface px-2 py-1"
                      />
                      <span className="text-xs text-faint">/ {pdfPages}쪽</span>
                    </div>
                    <p className="text-xs leading-relaxed text-muted">
                      «{book.part.title}» 에 들어갑니다 — 다른 부에 넣으려면 창을 닫고 목차에서 그 부를 고른 뒤 다시 여세요. 한 부 분량만 쪽 범위로
                      골라 넣으면 깔끔합니다. 4쪽에 30초~1분, 쓴 만큼 요금이 듭니다. 다 읽으면 이 부 끝에 바로 들어가고, 고치기는 쪽 화면에서 합니다. 다 끝날 때까지 이 창을 닫지 마세요.
                    </p>
                    <button
                      onClick={() => void readPdf()}
                      disabled={Boolean(busy) || aiOn === false}
                      className="glaze rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
                    >
                      클로드로 읽기 →
                    </button>
                  </div>
                )}
              </>
            )}

            {source === 'file' && (
              <>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line-strong px-4 py-10 text-center transition hover:border-accent hover:bg-wash">
                  <span className="text-sm font-medium text-accent">파일 고르기</span>
                  <span className="mt-1 text-xs leading-relaxed text-muted">
                    워드(.docx)는 안에 든 그림까지 함께 가져옵니다.
                    <br />
                    마크다운(.md)은 그림 파일을 같이 고르면 ![](이름.png) 과 이름으로 맞춰 넣습니다.
                    <br />
                    여러 파일을 고르면 이름 차례로 이어 붙입니다.
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".docx,.md,.markdown,.txt,.hwp,.hwpx,.pdf,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*"
                    className="hidden"
                    onChange={(e) => {
                      const fs = Array.from(e.target.files ?? [])
                      e.target.value = ''
                      if (fs.length) void readFiles(fs)
                    }}
                  />
                </label>
                <Rules />
              </>
            )}

            {source === 'images' && (
              <>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line-strong px-4 py-10 text-center transition hover:border-accent hover:bg-wash">
                  <span className="text-sm font-medium text-accent">그림 여러 장 고르기</span>
                  <span className="mt-1 text-xs text-muted">파일 이름 차례(그림1, 그림2 … 그림10)로 넣습니다.</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      setImgFiles(Array.from(e.target.files ?? []).sort((a, b) => natural(a.name, b.name)))
                      e.target.value = ''
                    }}
                  />
                </label>
                {imgFiles.length > 0 && (
                  <>
                    <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {imgFiles.map((f) => (
                        <figure key={f.name} className="text-center">
                          <Thumb file={f} />
                          <figcaption className="mt-0.5 truncate text-[10px] text-muted">{f.name}</figcaption>
                        </figure>
                      ))}
                    </div>
                    <div className="mt-3 space-y-1 text-sm">
                      <label className="flex items-center gap-2">
                        <input type="radio" checked={imgMode === 'fill'} onChange={() => setImgMode('fill')} />
                        그림 없는 꼭지에 앞에서부터 차례로 넣기 (지금 {emptyImageSlots}자리, 남으면 새 꼭지)
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="radio" checked={imgMode === 'new'} onChange={() => setImgMode('new')} />
                        그림마다 새 꼭지를 끝에 만들기
                      </label>
                    </div>
                    <button
                      onClick={commitImages}
                      disabled={Boolean(busy)}
                      className="glaze mt-3 rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
                    >
                      그림 {imgFiles.length}장 넣기
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        ) : (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-wash px-4 py-2 text-sm">
              <span>
                <b className="text-accent">{pages.length}</b>꼭지로 나눴습니다
              </span>
              <span className="text-xs text-muted">덩어리마다 «물음/답», «여기서 새 꼭지» 를 바로잡을 수 있습니다.</span>
              <button
                onClick={() => void splitWithClaude()}
                disabled={Boolean(busy)}
                className="ml-auto rounded-lg border border-accent px-3 py-1 text-xs text-accent hover:bg-accent-soft disabled:opacity-40"
                title="표시 없는 원고도 클로드가 읽고 물음 · 답 · 꼭지를 나눕니다 (요금이 듭니다)"
              >
                클로드로 나누기
              </button>
              <button onClick={() => setItems(null)} className="text-xs text-muted underline underline-offset-4">
                ← 다시 고르기
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              <ol className="space-y-1">
                {items.map((it, i) => {
                  const pageNo = items.slice(0, i + 1).filter((x, k) => x.start || k === 0).length
                  return (
                    <li key={i}>
                      {(it.start || i === 0) && (
                        <div className="mt-3 mb-1 flex items-center gap-2 text-[11px] font-medium text-accent">
                          <span>꼭지 {pageNo}</span>
                          <span className="h-px flex-1 bg-accent/30" />
                          {i > 0 && (
                            <button onClick={() => patchItem(i, { start: false })} className="font-normal text-muted hover:text-warn" title="앞 꼭지에 붙이기">
                              앞 꼭지에 붙이기 ↑
                            </button>
                          )}
                        </div>
                      )}
                      <div className="group/it flex items-start gap-2">
                        {it.kind === 'text' ? (
                          <button
                            onClick={() => patchItem(i, { role: it.role === 'q' ? 'a' : 'q' })}
                            title="눌러서 물음 ↔ 답"
                            className={`mt-0.5 w-9 shrink-0 rounded px-1 py-0.5 text-[11px] ${
                              it.role === 'q' ? 'bg-accent text-white' : 'bg-sunk text-muted'
                            }`}
                          >
                            {it.role === 'q' ? '물음' : '답'}
                          </button>
                        ) : (
                          <span className="mt-0.5 w-9 shrink-0 rounded bg-ok/15 px-1 py-0.5 text-center text-[11px] text-ok">그림</span>
                        )}
                        <div className="min-w-0 flex-1">
                          {it.kind === 'text' ? (
                            <p className={`font-serif text-[13px] leading-relaxed ${it.role === 'q' ? 'font-semibold' : ''}`}>{it.text}</p>
                          ) : it.src ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={it.src} alt="" className="max-h-24 rounded border border-line" />
                          ) : (
                            <p className="text-xs text-faint">[그림 자리{it.text ? `: ${it.text}` : ''}] — 나중에 쪽에서 넣습니다</p>
                          )}
                        </div>
                        <span className="flex shrink-0 gap-1 opacity-60 group-hover/it:opacity-100">
                          {!it.start && i > 0 && (
                            <button onClick={() => patchItem(i, { start: true })} className="rounded px-1 text-[11px] text-muted hover:text-accent" title="여기서 새 꼭지 시작">
                              ✂ 새 꼭지
                            </button>
                          )}
                          <button
                            onClick={() => setItems(items.filter((_, k) => k !== i).map((x, k) => (k === i && it.start ? { ...x, start: true } : x)))}
                            className="rounded px-1 text-[11px] text-muted hover:text-warn"
                            title="이 덩어리 빼기"
                          >
                            ×
                          </button>
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line px-4 py-3">
              <label className="flex items-center gap-1.5 text-sm">
                <input type="radio" checked={mode === 'append'} onChange={() => setMode('append')} />
                끝에 덧붙이기
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                <input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                이 부를 비우고 새로 ({book.pages.length}꼭지 지움)
              </label>
              <button
                onClick={() => void commit()}
                disabled={Boolean(busy) || pages.length === 0}
                className="glaze ml-auto rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                {pages.length}꼭지 넣기
              </button>
            </div>
          </>
        )}

      </div>
    </div>
  )
}

function Thumb({ file }: { file: File }) {
  const [url] = useState(() => URL.createObjectURL(file))
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" className="aspect-square w-full rounded border border-line object-cover" />
}

function Rules() {
  return (
    <details className="mt-3 rounded-lg bg-wash px-3 py-2 text-xs leading-relaxed text-muted">
      <summary className="cursor-pointer text-accent">어떻게 나누나요?</summary>
      <ul className="mt-2 list-disc space-y-1 pl-4">
        <li>한 줄이 한 단락입니다.</li>
        <li>
          <code>---</code> 줄이나 <code># 제목</code> 줄에서 새 꼭지가 시작됩니다.
        </li>
        <li>
          <code>물음:</code> <code>Q.</code> 로 시작하면 물음, <code>답:</code> <code>A.</code> 로 시작하면 답 (머리말은 떼어 냅니다).
        </li>
        <li>
          그림 앞은 물음, 그림 뒤는 답. 그림 자리만 잡으려면 <code>[그림]</code> 또는 <code>[그림: 설명]</code>.
        </li>
        <li>
          아무 표시가 없으면 그림을 가운데 두고, 그림 바로 앞의 <b>?</b> 로 끝나는 단락부터 그 꼭지의 물음으로 봅니다. 그림도 없으면 <b>?</b> 로 끝나는 단락이 새 꼭지를 엽니다.
        </li>
        <li>다음 화면에서 덩어리마다 바로잡을 수 있습니다.</li>
      </ul>
    </details>
  )
}
