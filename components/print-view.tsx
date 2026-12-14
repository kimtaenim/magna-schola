'use client'

import type { Layout } from '@/lib/book'
import { ordered } from '@/lib/exporters'
import type { Page, Part } from '@/lib/types'
import Link from 'next/link'
import { Fragment, useEffect, useState } from 'react'
import { OpenerPage, StaticPage } from './book-page'

/**
 * PDF 만들기 — 브라우저 인쇄로 «PDF로 저장».
 * 화면에 그린 쪽을 그대로 종이 크기(@page)에 한 장씩 놓는다. 명조 글꼴·줄바꿈이 화면과 같다.
 */
export function PrintView({
  parts,
  pages,
  layout,
  part,
  auto,
}: {
  parts: Part[]
  pages: Page[]
  layout: Layout
  part: string
  auto: boolean
}) {
  const chosen = part === 'all' ? parts : parts.filter((p) => p.id === part)
  const groups = ordered({ title: '', parts, pages, layout }).filter((g) => chosen.some((c) => c.id === g.part.id))
  const count = groups.reduce((n, g) => n + g.pages.length + (g.opener !== null ? 1 : 0), 0)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let live = true
    const imgs = Array.from(document.images)
    Promise.all([
      document.fonts.ready,
      ...imgs.map((im) => (im.complete ? Promise.resolve() : new Promise((r) => ((im.onload = r), (im.onerror = r))))),
    ]).then(() => {
      if (!live) return
      setReady(true)
      if (auto) setTimeout(() => window.print(), 300)
    })
    return () => {
      live = false
    }
  }, [auto])

  const name = part === 'all' ? '전체' : (chosen[0]?.title ?? '')

  return (
    <div className="min-h-dvh bg-sunk/60">
      <style>{`@page { size: ${layout.width}mm ${layout.height}mm; margin: 0; }`}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
        <Link href={part === 'all' ? '/export' : `/export?part=${part}`} className="text-sm text-muted hover:text-accent">
          ← 내보내기
        </Link>
        <span className="font-serif font-semibold">PDF — {name}</span>
        <span className="text-xs text-muted">
          {count}쪽 · {layout.width}×{layout.height}mm
        </span>
        <button
          onClick={() => window.print()}
          disabled={!ready}
          className="glaze ml-auto rounded-lg bg-accent px-4 py-1.5 text-sm text-white disabled:opacity-50"
        >
          {ready ? 'PDF로 저장 (인쇄 창)' : '그림·글꼴 싣는 중…'}
        </button>
        <p className="w-full text-[11px] leading-relaxed text-faint">
          인쇄 창에서 대상 «PDF로 저장», 여백 «없음», 배율 «100%(실제 크기)» 를 고르세요. 용지는 판형 크기로 저절로 잡힙니다 (크롬·엣지 권장).
        </p>
      </div>
      <div className="print-sheet flex flex-col items-center gap-6 py-6 print:block print:gap-0 print:py-0">
        {groups.map((g) => (
          <Fragment key={g.part.id}>
            {g.opener !== null && <OpenerPage title={g.part.title} subtitle={g.part.subtitle} layout={layout} folio={g.opener} screen={false} />}
            {g.pages.map(({ page, folio }) => (
              <StaticPage key={page.id} page={page} layout={layout} folio={folio} screen={false} chapter={g.part.title} />
            ))}
          </Fragment>
        ))}
        {count === 0 && <p className="no-print py-20 text-muted">내보낼 꼭지가 없습니다.</p>}
      </div>
    </div>
  )
}
