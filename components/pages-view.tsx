'use client'

import { updatePart } from '@/app/actions'
import { isRecto } from '@/lib/book'
import { STATUS_LABEL, STATUS_ORDER, type Page } from '@/lib/types'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { askRemove, useBook, type SaveState } from './book-context'
import { EditablePage, OpenerPage, StaticPage } from './book-page'

type View = 'single' | 'spread' | 'grid'

const SAVE_LABEL: Record<SaveState, string> = {
  clean: '',
  dirty: '…',
  saving: '저장 중',
  saved: '저장됨',
  error: '저장 실패 — 다시 시도합니다',
}

const ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2]
const MM = 96 / 25.4

/** 휴대폰 — 쪽 양옆에 남기는 틈(px). 쪽을 화면 너비에 꽉 맞춘다 */
const PHONE_GUTTER = 10
const isPhone = () => typeof window !== 'undefined' && window.innerWidth < 768

export function PagesView() {
  const book = useBook()
  const { part, pages, layout, folios, currentId } = book
  const current = pages.find((p) => p.id === currentId) ?? null
  const router = useRouter()
  const [view, setView] = useState<View>('single')
  const [zoom, setZoom] = useState(1)
  const scroller = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const pickFor = useRef<string | null>(null)

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const v = localStorage.getItem('ms.view') as View | null
    if (v === 'single' || v === 'spread' || v === 'grid') setView(v)
    const z = Number(localStorage.getItem('ms.zoom'))
    const el0 = scroller.current
    // 휴대폰에선 늘 쪽 하나가 화면 너비를 꽉 채우게 — 글씨가 너무 작아지지 않도록
    const fitW = el0 ? (el0.clientWidth - PHONE_GUTTER) / (layout.width * MM) : 0
    if (isPhone() && fitW > 0) setZoom(Math.floor(fitW * 100) / 100)
    else if (z > 0) setZoom(z)
    else if (scroller.current) {
      // 처음엔 한 쪽이 칸에 다 보이게
      const el = scroller.current
      const w = (el.clientWidth - 48) / (layout.width * MM)
      const h = (el.clientHeight - 90) / (layout.height * MM)
      setZoom(Math.min(1.5, Math.max(0.4, Math.floor(Math.min(w, h) * 20) / 20)))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect */

  const changeView = (v: View) => {
    setView(v)
    localStorage.setItem('ms.view', v)
  }
  const changeZoom = (z: number) => {
    setZoom(z)
    localStorage.setItem('ms.zoom', String(z))
  }
  const fit = () => {
    const el = scroller.current
    if (!el) return
    const w = (el.clientWidth - (isPhone() ? PHONE_GUTTER : 48)) / ((view === 'spread' ? 2 : 1) * layout.width * MM)
    const h = (el.clientHeight - 64) / (layout.height * MM)
    changeZoom(Math.max(0.3, Math.floor(Math.min(w, view === 'grid' ? w : h) * 100) / 100))
  }

  const pick = (id: string) => {
    pickFor.current = id
    fileInput.current?.click()
  }

  const pageEl = (p: Page) => (
    <EditablePage
      page={p}
      layout={layout}
      folio={folios[p.id] ?? 0}
      current={p.id === currentId}
      onChange={(patch) => book.update(p.id, patch)}
      onFocus={() => currentId !== p.id && book.select(p.id)}
      onPickImage={() => pick(p.id)}
      onDropImage={(f) => void book.setImage(p.id, f)}
      onFit={(fit) => book.setFit(p.id, fit)}
      chapter={part.title}
    />
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 머리줄 — 부 이름과 보기 */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-surface px-3 py-1.5">
        <PartTitle
          key={part.id + part.title + part.subtitle}
          title={part.title}
          subtitle={part.subtitle}
          onSave={async (patch) => {
            await updatePart(part.id, patch)
            router.refresh()
          }}
        />
        <span className="text-[11px] text-faint tabular-nums">
          {pages.length}꼭지
        </span>
        <span className={`text-[11px] ${book.saveState === 'error' ? 'text-warn' : 'text-faint'}`}>{SAVE_LABEL[book.saveState]}</span>

        {/* 폰 · 좁은 화면에서도 늘 보이게 — 목차 칸은 거기서 감춰져 있다 */}
        <span className="flex items-center gap-1">
          <button
            onClick={() => window.dispatchEvent(new Event('ms:import'))}
            className="glaze rounded-md bg-accent px-2.5 py-1 text-xs text-white hover:bg-accent-deep"
          >
            불러오기
          </button>
          <button
            onClick={() => void book.addPage(currentId ?? null)}
            title="지금 쪽 뒤에 새 꼭지"
            className="rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:border-accent hover:text-accent"
          >
            + 꼭지
          </button>
          {current && (
            <button
              onClick={() => askRemove(book, current)}
              title="지금 고르고 있는 쪽을 지웁니다"
              className="rounded-md border border-line px-2.5 py-1 text-xs text-muted hover:border-warn hover:text-warn"
            >
              {folios[current.id]}쪽 지우기
            </button>
          )}
          <button
            onClick={book.undo}
            disabled={!book.canUndo}
            title="되돌리기 (Ctrl/⌘ + Z)"
            aria-label="되돌리기"
            className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:border-accent hover:text-accent disabled:opacity-35 disabled:hover:border-line disabled:hover:text-muted"
          >
            ↶ 되돌리기
          </button>
          <button
            onClick={book.redo}
            disabled={!book.canRedo}
            title="다시 하기 (Ctrl/⌘ + Shift + Z)"
            aria-label="다시 하기"
            className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:border-accent hover:text-accent disabled:opacity-35 disabled:hover:border-line disabled:hover:text-muted"
          >
            ↷
          </button>
        </span>

        <span className="ml-auto flex items-center gap-1">
          {(
            [
              ['single', '한 쪽', '한 쪽씩 세로로'],
              ['spread', '펼침면', '책을 펼친 모양으로 두 쪽씩'],
              ['grid', '훑어보기', '작게 여러 쪽을 — 누르면 그 쪽으로'],
            ] as const
          ).map(([k, label, hint]) => (
            <button
              key={k}
              onClick={() => changeView(k)}
              title={hint}
              className={`rounded-md px-2.5 py-0.5 text-[11px] transition ${
                view === k ? 'bg-accent font-medium text-white' : 'text-muted hover:bg-wash hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-line" />
          <button
            className="rounded px-1.5 text-sm text-muted hover:text-accent"
            title="작게"
            onClick={() => changeZoom(ZOOMS.filter((z) => z < zoom - 0.001).at(-1) ?? Math.max(0.3, zoom - 0.1))}
          >
            −
          </button>
          <button className="w-10 text-center text-[11px] text-muted tabular-nums hover:text-accent" title="칸에 맞추기" onClick={fit}>
            {Math.round(zoom * 100)}%
          </button>
          <button
            className="rounded px-1.5 text-sm text-muted hover:text-accent"
            title="크게"
            onClick={() => changeZoom(ZOOMS.find((z) => z > zoom + 0.001) ?? zoom)}
          >
            +
          </button>
        </span>
      </div>

      {book.notice && <Notice text={book.notice} clear={book.setNotice} />}

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          const id = pickFor.current
          e.target.value = ''
          if (f && id) void book.setImage(id, f)
        }}
      />

      <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-sunk/60">
        <ChapterNav />
          {pages.length === 0 && (
            <div className="mx-auto max-w-sm py-20 text-center font-sans">
              <p className="font-serif text-lg">«{part.title}» 에 아직 꼭지가 없습니다</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                위의 «불러오기» 로 원고(붙여넣기 · 워드 · 그림 여러 장)를 한꺼번에 넣거나,
                <br />
                아래 단추로 한 쪽씩 씁니다.
              </p>
              <button
                onClick={() => void book.addPage(null)}
                className="glaze mt-5 rounded-lg bg-accent px-4 py-2 text-sm text-white hover:bg-accent-deep"
              >
                + 첫 꼭지
              </button>
            </div>
          )}

        <Scaled zoom={zoom} scroller={scroller} wrap={view === 'grid'}>
          {view === 'single' && (
            <div className="flex flex-col items-center">
              {layout.openers && book.openerFolio !== null && (
                <div className="mb-10">
                  <OpenerPage title={part.title} subtitle={part.subtitle} layout={layout} folio={book.openerFolio} />
                </div>
              )}
              {pages.map((p, i) => (
                <Fragment key={p.id}>
                  <div ref={(el) => book.register(p.id, el)} className="scroll-mt-10" data-page-id={p.id}>
                    <PageLabel page={p} index={i} total={pages.length} />
                    <div className="relative">
                      {pageEl(p)}
                      {book.uploading[p.id] && <Uploading />}
                    </div>
                  </div>
                  <AddBetween onAdd={() => void book.addPage(p.id)} />
                </Fragment>
              ))}
            </div>
          )}

          {view === 'spread' && <Spreads pageEl={pageEl} />}

          {view === 'grid' && (
            <div className="flex flex-wrap justify-center gap-6">
              {pages.map((p) => (
                <button
                  key={p.id}
                  ref={(el) => book.register(p.id, el)}
                  onClick={() => {
                    changeView('single')
                    setTimeout(() => book.select(p.id, true), 30)
                  }}
                  className="text-left"
                  title="눌러서 이 쪽 고치기"
                >
                  <StaticPage page={p} layout={layout} folio={folios[p.id] ?? 0} current={p.id === currentId} chapter={part.title} />
                </button>
              ))}
            </div>
          )}
        </Scaled>
        {pages.length > 0 && <ChapterNav />}
      </div>
    </div>
  )
}

/** 부 이름을 짧게 — 인공지능 8장면은 AI, 나머지는 1·2·3·4. 차례는 목차 순서 그대로 */
function partLabel(parts: { id: string; kind: string; title: string }[], id: string) {
  const p = parts.find((x) => x.id === id)!
  if (p.kind === 'front') return /인공지능|AI/i.test(p.title) ? 'AI' : p.title.slice(0, 2)
  return String(parts.filter((x) => x.kind === 'part').findIndex((x) => x.id === id) + 1)
}

/** 원고 위·아래 — ‹ 이전 부 · 1 2 AI 3 4 · 다음 부 › (목차 순서 그대로) */
function ChapterNav() {
  const { parts, part } = useBook()
  if (parts.length < 2) return null
  const i = parts.findIndex((p) => p.id === part.id)
  const prev = parts[i - 1]
  const next = parts[i + 1]
  const edge = 'rounded-md px-2.5 py-1 text-xs transition'
  const off = `${edge} text-faint/60`
  const on = `${edge} text-muted hover:bg-surface hover:text-accent`
  return (
    <nav className="no-print flex items-center justify-center gap-1 px-2 py-3 font-sans" aria-label="부 이동">
      {prev ? (
        <Link href={`/p/${prev.id}`} className={on} title={prev.title}>
          ‹ 이전 부
        </Link>
      ) : (
        <span className={off}>‹ 이전 부</span>
      )}
      <span className="mx-1 flex items-center gap-0.5">
        {parts.map((p) => (
          <Link
            key={p.id}
            href={`/p/${p.id}`}
            title={p.title}
            aria-current={p.id === part.id ? 'page' : undefined}
            className={`min-w-7 rounded-md px-2 py-1 text-center text-xs tabular-nums transition ${
              p.id === part.id ? 'bg-accent font-semibold text-white' : 'text-muted hover:bg-surface hover:text-accent'
            }`}
          >
            {partLabel(parts, p.id)}
          </Link>
        ))}
      </span>
      {next ? (
        <Link href={`/p/${next.id}`} className={on} title={next.title}>
          다음 부 ›
        </Link>
      ) : (
        <span className={off}>다음 부 ›</span>
      )}
    </nav>
  )
}

/**
 * 쪽들을 배율대로 줄이고 키운다.
 * CSS zoom 대신 transform 을 쓴다 — 아이폰 사파리는 zoom 으로 줄인 글자를
 * 최소 글자 크기에 맞춰 도로 키워서, 글이 판면을 넘고 그림이 쪼그라들었다.
 */
function Scaled({
  zoom,
  scroller,
  wrap,
  children,
}: {
  zoom: number
  /** 훑어보기 — 칸 너비에서 줄을 바꾼다 */
  wrap: boolean
  scroller: React.RefObject<HTMLDivElement | null>
  children: React.ReactNode
}) {
  const inner = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0, outer: 0 })
  useLayoutEffect(() => {
    const el = inner.current
    // 부모의 ref 는 자식 effect 뒤에 붙으므로 DOM 에서 직접 찾는다
    const sc = scroller.current ?? (el?.parentElement?.parentElement as HTMLDivElement | null | undefined)
    if (!el || !sc) return
    const measure = () => setSize({ w: el.offsetWidth, h: el.offsetHeight, outer: sc.clientWidth })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    ro.observe(sc)
    return () => ro.disconnect()
  }, [scroller, wrap])
  return (
    <div style={{ width: size.w * zoom, height: size.h * zoom, margin: '0 auto' }}>
      <div
        ref={inner}
        className="px-1 py-4 md:px-6 md:py-8"
        style={{
          width: wrap && size.outer ? size.outer / zoom : 'max-content',
          minWidth: size.outer ? size.outer / zoom : undefined,
          transform: `scale(${zoom})`,
          transformOrigin: '0 0',
        }}
      >
        {children}
      </div>
    </div>
  )
}

function Spreads({ pageEl }: { pageEl: (p: Page) => React.ReactNode }) {
  const book = useBook()
  const { pages, folios, layout } = book
  // 짝수 쪽은 왼쪽, 홀수 쪽은 오른쪽
  const rows: (Page | null)[][] = []
  let row: (Page | null)[] = []
  pages.forEach((p, i) => {
    const f = folios[p.id] ?? i + 1
    if (row.length === 0 && isRecto(f)) row.push(null)
    row.push(p)
    if (row.length === 2) {
      rows.push(row)
      row = []
    }
  })
  if (row.length) rows.push([...row, null])
  const blank = <div className="bp" style={{ width: `${layout.width}mm`, height: `${layout.height}mm` }} />
  return (
    <div className="flex flex-col items-center gap-12">
      {rows.map((r, k) => (
        <div key={k} className="flex">
          {r.map((p, j) =>
            p ? (
              <div key={p.id} ref={(el) => book.register(p.id, el)} className="relative">
                {pageEl(p)}
                {book.uploading[p.id] && <Uploading />}
              </div>
            ) : (
              <div key={`b${j}`} className="opacity-0">
                {blank}
              </div>
            ),
          )}
        </div>
      ))}
    </div>
  )
}

function PageLabel({ page, index, total }: { page: Page; index: number; total: number }) {
  const book = useBook()
  const folio = book.folios[page.id]
  const btn = 'rounded px-1.5 py-0.5 text-muted transition hover:bg-surface hover:text-accent disabled:opacity-30'
  return (
    <div className="mb-1.5 flex items-center gap-1 font-sans text-[11px]" style={{ width: `${book.layout.width}mm` }}>
      <span className="font-medium text-accent-deep tabular-nums">{folio}쪽</span>
      <span className="text-faint">· {index + 1}번째 꼭지</span>
      <select
        value={page.status}
        onChange={(e) => book.update(page.id, { status: e.target.value as Page['status'] })}
        className="ml-1 rounded border-0 bg-transparent py-0 text-[11px] text-muted"
        style={{ fontSize: 11 }}
      >
        {STATUS_ORDER.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      <span className="ml-auto flex gap-0.5">
        <button className={btn} title="앞으로" disabled={index === 0} onClick={() => void book.shift(page.id, 'up')}>
          ↑
        </button>
        <button className={btn} title="뒤로" disabled={index === total - 1} onClick={() => void book.shift(page.id, 'down')}>
          ↓
        </button>
        <button
          className={`${btn} hover:!text-warn`}
          title="이 꼭지 지우기"
          onClick={() => askRemove(book, page)}
        >
          × 지우기
        </button>
      </span>
    </div>
  )
}

function AddBetween({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="group/add flex h-10 items-center justify-center font-sans">
      <button
        onClick={onAdd}
        className="rounded-full px-3 py-0.5 text-[11px] text-transparent transition group-hover/add:bg-surface group-hover/add:text-muted hover:!text-accent"
      >
        + 여기에 꼭지
      </button>
    </div>
  )
}

function Uploading() {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-white/60 font-sans text-sm text-accent">그림 올리는 중…</div>
  )
}

function PartTitle({
  title,
  subtitle,
  onSave,
}: {
  title: string
  subtitle: string
  onSave: (p: { title?: string; subtitle?: string }) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [t, setT] = useState(title)
  const [s, setS] = useState(subtitle)
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} title="부 이름 · 부제 고치기" className="min-w-0 truncate text-left">
        <span className="font-serif text-[15px] font-semibold">{title}</span>
        {subtitle && <span className="ml-2 text-xs text-muted">{subtitle}</span>}
      </button>
    )
  }
  const done = async () => {
    setOpen(false)
    await onSave({ title: t, subtitle: s })
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <input value={t} onChange={(e) => setT(e.target.value)} className="w-48 rounded border border-line px-1.5 py-0.5 text-sm" placeholder="부 이름" />
      <input value={s} onChange={(e) => setS(e.target.value)} className="w-40 rounded border border-line px-1.5 py-0.5 text-sm" placeholder="부제 (부 제목 쪽에)" />
      <button onClick={done} className="rounded bg-accent px-2 py-0.5 text-xs text-white">
        저장
      </button>
      <button onClick={() => setOpen(false)} className="px-1 text-xs text-muted">
        취소
      </button>
    </span>
  )
}

function Notice({ text, clear }: { text: string; clear: (v: null) => void }) {
  // clear 는 useState 의 setter 라 바뀌지 않는다 — 10초 뒤 저절로 닫힌다
  useEffect(() => {
    const t = setTimeout(() => clear(null), 10000)
    return () => clearTimeout(t)
  }, [text, clear])
  return (
    <div role="status" className="flex shrink-0 items-center gap-2 border-b border-ok/30 bg-ok/10 px-4 py-2 text-sm text-ok">
      <span className="min-w-0 flex-1">✓ {text}</span>
      <button onClick={() => clear(null)} className="px-1 text-base leading-none" aria-label="닫기">
        ×
      </button>
    </div>
  )
}
