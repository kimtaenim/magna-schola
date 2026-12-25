'use client'

import { listRevisions, type Revision } from '@/app/actions'
import { BOOK_FONTS, DEFAULT_LAYOUT, TRIMS, bookFont, type Layout } from '@/lib/book'
import { fileUrl } from '@/lib/types'
import { useEffect, useState } from 'react'
import { AiPane } from './ai-pane'
import { useBook } from './book-context'
import { PageCopyBlocks } from './copy-blocks'

type Tab = 'copy' | 'ai' | 'history' | 'note' | 'layout'

export function SidePane() {
  const [tab, setTab] = useState<Tab>('copy')
  const book = useBook()
  const page = book.pages.find((p) => p.id === book.currentId) ?? null
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="rule-double flex shrink-0 items-center gap-1 bg-surface px-2 py-1.5 pr-10">
        {(
          [
            ['copy', '복사'],
            ['ai', '클로드'],
            ['history', '이력'],
            ['note', '메모'],
            ['layout', '판형'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-md px-2.5 py-0.5 text-[11px] transition ${
              tab === k ? 'bg-accent font-medium text-white' : 'text-muted hover:bg-wash hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {/* 클로드 칸은 늘 살려 둔다 — 다른 탭을 보고 와도 받은 제안이 남게 */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3" hidden={tab !== 'ai'}>
        <AiPane />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3" hidden={tab === 'ai'}>
        {tab === 'layout' ? (
          <LayoutForm />
        ) : !page ? (
          <p className="text-sm text-faint">쪽을 하나 누르면 여기에 그 쪽이 펼쳐집니다.</p>
        ) : tab === 'copy' ? (
          <>
            <p className="mb-2 text-[11px] text-faint">
              {book.folios[page.id]}쪽 — 단락을 누르면 그 단락이 복사됩니다. 그림은 그림째 복사됩니다.
            </p>
            <PageCopyBlocks
              page={page}
              folio={book.folios[page.id] ?? 0}
              onImageFile={(f) => void book.setImage(page.id, f)}
            />
            {book.uploading[page.id] && <p className="mt-1 text-xs text-accent">그림 올리는 중…</p>}
          </>
        ) : tab === 'history' ? (
          <History key={page.id} pageId={page.id} />
        ) : (
          <div>
            <p className="mb-2 text-[11px] text-faint">{book.folios[page.id]}쪽 편집 메모 — 책에는 나가지 않습니다.</p>
            <textarea
              value={page.note}
              onChange={(e) => book.update(page.id, { note: e.target.value })}
              rows={12}
              placeholder="확인할 것, 그림 요청, 출처 …"
              className="w-full rounded-lg border border-line bg-surface p-3 text-sm leading-relaxed outline-none focus:border-accent"
            />
          </div>
        )}
      </div>
    </div>
  )
}

function History({ pageId }: { pageId: string }) {
  const book = useBook()
  const [rows, setRows] = useState<Revision[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void book.flush().then(() =>
      listRevisions(pageId).then((r) => {
        if (live) setRows(r)
      }),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId])

  if (!rows) return <p className="text-sm text-faint">불러오는 중…</p>
  if (rows.length === 0)
    return (
      <p className="text-sm leading-relaxed text-faint">
        아직 이력이 없습니다. 고치기 시작하면 고치기 전 글이 10분마다 한 판씩 여기에 남습니다.
      </p>
    )
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li key={r.id} className="rounded-md border border-line bg-surface">
          <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-baseline gap-2 px-3 py-2 text-left">
            <span className="shrink-0 text-[11px] text-muted tabular-nums">
              {new Date(r.created_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </span>
            <span className="min-w-0 flex-1 truncate font-serif text-[13px]">{r.question.split('\n')[0] || '(물음 없음)'}</span>
          </button>
          {open === r.id && (
            <div className="border-t border-line px-3 py-2 font-serif text-[13px] leading-relaxed">
              <p className="font-semibold whitespace-pre-wrap">{r.question}</p>
              {r.image_id && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileUrl(r.image_id)} alt="" className="my-2 max-h-28 rounded" />
              )}
              <p className="whitespace-pre-wrap">{r.answer}</p>
              <button
                onClick={() => {
                  if (!confirm('이 판으로 되돌립니다. 지금 글은 이력에 남습니다.')) return
                  book.update(pageId, { question: r.question, answer: r.answer, image_id: r.image_id, caption: r.caption })
                }}
                className="mt-2 rounded-md bg-accent px-2.5 py-1 font-sans text-xs text-white"
              >
                이 판으로 되돌리기
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

function LayoutForm() {
  const { layout, setLayout } = useBook()
  const set = <K extends keyof Layout>(k: K, v: Layout[K]) => setLayout({ ...layout, [k]: v })
  const trim = TRIMS.find((t) => t.width === layout.width && t.height === layout.height)
  const num = (k: keyof Layout, label: string, step = 1, unit = '') => (
    <label className="flex items-center justify-between gap-2 py-1 text-xs text-muted">
      <span>{label}</span>
      <span className="flex items-center gap-1">
        <input
          type="number"
          step={step}
          value={layout[k] as number}
          onChange={(e) => {
            const n = Number(e.target.value)
            if (Number.isFinite(n)) set(k, n as never)
          }}
          className="w-20 rounded border border-line bg-surface px-1.5 py-0.5 text-right text-xs text-ink tabular-nums"
          style={{ fontSize: 12 }}
        />
        <span className="w-5 text-faint">{unit}</span>
      </span>
    </label>
  )
  const check = (k: keyof Layout, label: string) => (
    <label className="flex items-center justify-between gap-2 py-1 text-xs text-muted">
      <span>{label}</span>
      <input type="checkbox" checked={layout[k] as boolean} onChange={(e) => set(k, e.target.checked as never)} />
    </label>
  )
  return (
    <div className="space-y-4">
      <p className="text-[11px] leading-relaxed text-faint">
        고치는 대로 가운데 쪽들이 바로 바뀝니다. PDF · 워드 내보내기도 이 값을 따릅니다.
      </p>
      <section>
        <h3 className="pane-title mb-1">판형</h3>
        <select
          value={trim?.key ?? ''}
          onChange={(e) => {
            const t = TRIMS.find((x) => x.key === e.target.value)
            if (t) setLayout({ ...layout, width: t.width, height: t.height })
          }}
          className="mb-1 w-full rounded border border-line bg-surface px-2 py-1 text-xs"
          style={{ fontSize: 12 }}
        >
          {!trim && <option value="">직접 ({layout.width}×{layout.height})</option>}
          {TRIMS.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
        {num('width', '가로', 1, 'mm')}
        {num('height', '세로', 1, 'mm')}
      </section>
      <section>
        <h3 className="pane-title mb-1">여백</h3>
        {num('top', '위', 0.5, 'mm')}
        {num('bottom', '아래', 0.5, 'mm')}
        {num('inner', '안쪽 (책등)', 0.5, 'mm')}
        {num('outer', '바깥쪽', 0.5, 'mm')}
      </section>
      <section>
        <h3 className="pane-title mb-1">글</h3>
        {num('fontSize', '본문 크기', 0.25, 'pt')}
        {num('tracking', '자간', 0.5, '%')}
        {num('lineHeight', '줄 간격', 0.05, '배')}
        {num('indent', '첫 줄 들여쓰기', 0.5, '자')}
        {num('paraGap', '단락 사이', 0.25, '줄')}
        {check('justify', '양끝 맞춤 (끄면 왼쪽 정렬)')}
        {check('keepAll', '어절 단위 줄바꿈 (끄면 글자 단위)')}
        {check('questionBold', '물음을 굵게')}
        {check('questionIndent', '물음도 들여쓰기')}
        {num('questionSize', '물음 크기 (0=본문과 같게)', 0.25, 'pt')}
        {num('imageGap', '글과 그림 사이', 0.5, 'mm')}
        <label className="flex items-center justify-between gap-2 py-1 text-xs text-muted">
          <span>본문 글꼴</span>
          <select
            value={bookFont(layout.fontName).name}
            onChange={(e) => set('fontName', e.target.value)}
            className="w-36 rounded border border-line bg-surface px-1.5 py-0.5 text-xs text-ink"
            style={{ fontSize: 12 }}
          >
            {BOOK_FONTS.map((f) => (
              <option key={f.name} value={f.name}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
      </section>
      <section>
        <h3 className="pane-title mb-1">쪽</h3>
        {check('folio', '쪽 번호')}
        {check('runningFoot', '쪽 아래 머리말 (짝수 쪽 책 제목 · 홀수 쪽 부 제목)')}
        {layout.runningFoot && (
          <label className="flex items-center justify-between gap-2 py-1 text-xs text-muted">
            <span>책 제목</span>
            <input
              value={layout.bookTitle}
              onChange={(e) => set('bookTitle', e.target.value)}
              className="w-36 rounded border border-line bg-surface px-1.5 py-0.5 text-xs text-ink"
              style={{ fontSize: 12 }}
            />
          </label>
        )}
        {num('firstFolio', '첫 꼭지의 쪽 번호')}
        {check('openers', '부마다 부 제목 쪽 넣기')}
      </section>
      <button
        onClick={() => confirm('판형 설정을 처음 값으로 돌립니다.') && setLayout(DEFAULT_LAYOUT)}
        className="text-xs text-muted underline underline-offset-4 hover:text-warn"
      >
        처음 값으로
      </button>
    </div>
  )
}
