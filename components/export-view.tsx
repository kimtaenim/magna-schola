'use client'

import { paragraphs, safeName, type Layout } from '@/lib/book'
import { copyText, download } from '@/lib/clipboard'
import { buildDocx, buildHtml, buildImagesZip, buildMarkdownZip, buildTxt, ordered, type BookData } from '@/lib/exporters'
import type { Page, Part } from '@/lib/types'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { StaticPage } from './book-page'
import { PageCopyBlocks } from './copy-blocks'

const BOOK_TITLE = '위대한 수업'

export function ExportView({
  parts,
  pages,
  layout,
  initialPart,
}: {
  parts: Part[]
  pages: Page[]
  layout: Layout
  initialPart: string
}) {
  const router = useRouter()
  const [part, setPart] = useState(parts.some((p) => p.id === initialPart) ? initialPart : 'all')
  const [busy, setBusy] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const chosen = part === 'all' ? parts : parts.filter((p) => p.id === part)
  const data: BookData = {
    title: part === 'all' ? BOOK_TITLE : `${BOOK_TITLE} — ${chosen[0]?.title ?? ''}`,
    // 쪽 번호는 책 전체 기준으로 매기므로 부는 다 넘기고, 꼭지만 고른 부의 것으로
    parts,
    pages: pages.filter((p) => chosen.some((c) => c.id === p.part_id)),
    layout,
  }
  const groups = ordered(data)
  const total = data.pages.length
  const name = safeName(data.title)

  const run = async (label: string, make: (step: (s: string) => void) => Promise<Blob> | Blob, ext: string) => {
    setBusy(`${label} 만드는 중…`)
    try {
      const blob = await make((s) => setBusy(`${label} 만드는 중… ${s}`))
      download(blob, `${name}.${ext}`)
      setBusy(null)
    } catch (e) {
      console.error(e)
      setBusy(`${label}를 만들지 못했습니다: ${e instanceof Error ? e.message : ''}`)
    }
  }

  const btn =
    'rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink transition hover:border-accent hover:text-accent disabled:opacity-40'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-line bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
          <select
            value={part}
            onChange={(e) => {
              setPart(e.target.value)
              router.replace(`/export${e.target.value === 'all' ? '' : `?part=${e.target.value}`}`, { scroll: false })
            }}
            className="rounded-lg border border-line bg-surface px-2 py-1.5 font-serif text-sm"
          >
            <option value="all">책 전체</option>
            {parts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted">{total}꼭지</span>
          <span className="mx-1 h-5 w-px bg-line" />
          <a
            href={`/print?part=${part}&auto=1`}
            target="_blank"
            rel="noreferrer"
            className={`glaze rounded-lg bg-accent px-3 py-1.5 text-sm text-white transition hover:bg-accent-deep ${total ? '' : 'pointer-events-none opacity-40'}`}
            title="새 창에서 인쇄 창이 열립니다 — «PDF로 저장»"
          >
            PDF
          </a>
          <button disabled={!total || !!busy} className={btn} onClick={() => run('워드', (s) => buildDocx(data, s), 'docx')}>
            워드 (.docx)
          </button>
          <button disabled={!total || !!busy} className={btn} onClick={() => run('HTML', (s) => buildHtml(data, s), 'html')}>
            HTML
          </button>
          <button disabled={!total || !!busy} className={btn} onClick={() => run('마크다운', (s) => buildMarkdownZip(data, s), 'md.zip')}>
            마크다운 + 그림 (.zip)
          </button>
          <button disabled={!total || !!busy} className={btn} onClick={() => run('글', () => buildTxt(data), 'txt')}>
            글만 (.txt)
          </button>
          <button disabled={!total || !!busy} className={btn} onClick={() => run('그림 묶음', (s) => buildImagesZip(data, s), 'images.zip')}>
            그림만 (.zip)
          </button>
        </div>
        {busy && <p className="mx-auto mt-2 max-w-5xl text-xs text-accent">{busy}</p>}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-6">
          <p className="mb-6 text-sm leading-relaxed text-muted">
            단락을 누르면 그 단락이, «그림 복사» 를 누르면 그림이 클립보드에 들어갑니다 — 다른 곳에 바로 붙여 넣으세요. «꼭지 통째로» 는 글과 그림을 함께 복사해 워드·한글에 서식째 붙습니다.
          </p>
          {groups.length === 0 && <p className="py-16 text-center text-muted">내보낼 꼭지가 없습니다.</p>}
          {groups.map((g) => (
            <section key={g.part.id} className="mb-12">
              <div className="rule-double mb-4 flex flex-wrap items-baseline gap-3 pb-2">
                <h2 className="font-serif text-xl font-semibold">{g.part.title}</h2>
                <span className="text-xs text-muted">{g.pages.length}꼭지</span>
                <button
                  className="ml-auto text-xs text-muted hover:text-accent"
                  onClick={async () => {
                    await copyText(
                      g.pages
                        .map(({ page }) => [...paragraphs(page.question), '', ...paragraphs(page.answer)].join('\n'))
                        .join('\n\n'),
                    )
                    setCopied(g.part.id)
                    setTimeout(() => setCopied(null), 1300)
                  }}
                >
                  {copied === g.part.id ? '✓ 복사됨' : '⧉ 이 부 글 전체 복사'}
                </button>
              </div>
              <ol className="space-y-8">
                {g.pages.map(({ page, folio }) => (
                  <li key={page.id} className="grid gap-4 md:grid-cols-[auto_1fr]">
                    <Link href={`/p/${g.part.id}#${page.id}`} title="이 쪽 고치러 가기" className="hidden self-start md:block">
                      <div style={{ zoom: 0.55 }}>
                        <StaticPage page={page} layout={layout} folio={folio} chapter={g.part.title} />
                      </div>
                      <p className="mt-1 text-center text-[11px] text-muted">{folio}쪽 · 고치기</p>
                    </Link>
                    <div className="min-w-0">
                      <p className="mb-1 text-[11px] font-medium text-accent md:hidden">{folio}쪽</p>
                      <PageCopyBlocks page={page} folio={folio} />
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
