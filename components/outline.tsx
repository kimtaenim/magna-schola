'use client'

import { createPart, deletePart, shiftPart, updatePart } from '@/app/actions'
import { STATUS_LABEL } from '@/lib/types'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { askRemove, useBook } from './book-context'

const ROW_BTN =
  'rounded px-2 py-1 text-sm text-muted transition hover:bg-surface hover:text-accent lg:px-1 lg:py-0 lg:text-[11px]'

const STATUS_DOT: Record<string, string> = {
  draft: 'bg-line-strong',
  review: 'bg-warn',
  done: 'bg-ok',
}

/** 폰에서 목차의 꼭지를 누르면 쪽 탭으로 넘긴다 */
export function showMain() {
  window.dispatchEvent(new CustomEvent('ms:tab', { detail: 'main' }))
}

export function Outline({ onImport }: { onImport: () => void }) {
  const book = useBook()
  const { parts, part, pages, folios, currentId, select } = book
  const router = useRouter()
  const [busy, start] = useTransition()
  const [naming, setNaming] = useState<{ id: string; title: string } | null>(null)
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (naming?.id) box.current?.select()
  }, [naming?.id])

  const rename = () => {
    const it = naming
    setNaming(null)
    if (!it || !it.title.trim()) return
    start(async () => {
      await updatePart(it.id, { title: it.title })
      router.refresh()
    })
  }

  const addPart = () =>
    start(async () => {
      const title = prompt('새 부의 이름', `${parts.filter((p) => p.kind === 'part').length + 1}부 `)
      if (!title?.trim()) return
      const r = await createPart({ title })
      router.push(`/p/${r.id}`)
    })

  const removePart = (id: string, title: string, count: number) =>
    start(async () => {
      if (!confirm(`«${title}» 을 지웁니다.\n\n안의 꼭지 ${count}개도 함께 사라집니다. 되돌릴 수 없습니다.`)) return
      await deletePart(id)
      if (id === part.id) router.push('/')
      else router.refresh()
    })

  /* ------------------------------------------------ 꼭지 끌어 옮기기 */
  const list = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; slot: number; toPart: string | null } | null>(null)
  const grab = (id: string) => (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    const others = pages.filter((p) => p.id !== id)
    const rectOf = (pid: string) =>
      list.current?.querySelector<HTMLElement>(`[data-page="${pid}"]`)?.getBoundingClientRect() ?? null
    const slotAt = (y: number) => {
      let k = 0
      for (const o of others) {
        const r = rectOf(o.id)
        if (r && y > r.top + r.height / 2) k++
      }
      return k
    }
    const partAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-part]')
      const pid = el?.dataset.part ?? null
      return pid && pid !== part.id ? pid : null
    }
    let state = { id, slot: slotAt(e.clientY), toPart: null as string | null }
    setDrag(state)
    const move = (ev: PointerEvent) => {
      const next = { id, slot: slotAt(ev.clientY), toPart: partAt(ev.clientX, ev.clientY) }
      if (next.slot !== state.slot || next.toPart !== state.toPart) {
        state = next
        setDrag(next)
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      setDrag(null)
      if (state.toPart) {
        void book.moveTo(id, state.toPart, null, null)
        return
      }
      const was = pages.findIndex((p) => p.id === id)
      if (was === state.slot) return
      const before = others[state.slot - 1]?.id ?? null
      const after = others[state.slot]?.id ?? null
      void book.moveTo(id, part.id, before, after)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  const dropLine = (() => {
    if (!drag || drag.toPart) return null
    const sibs = pages.filter((p) => p.id !== drag.id)
    if (sibs.length === 0) return null
    return drag.slot < sibs.length ? { id: sibs[drag.slot].id, edge: 'top' } : { id: sibs[sibs.length - 1].id, edge: 'bottom' }
  })()

  return (
    <div className="flex min-h-full flex-col">
      <div className="rule-double sticky top-0 z-10 flex items-center justify-between bg-surface px-3 py-2.5 pr-10">
        <span className="pane-title">목 차</span>
        <span className="text-xs text-faint">{parts.reduce((n, p) => n + (p.id === part.id ? pages.length : p.page_count), 0)}꼭지</span>
      </div>

      <div ref={list} className="flex-1 py-1">
        {parts.map((p, pi) => {
          const active = p.id === part.id
          const count = active ? pages.length : p.page_count
          return (
            <div key={p.id}>
              <div
                data-part={p.id}
                className={`group/row relative ${drag?.toPart === p.id ? 'bg-accent-soft ring-2 ring-accent ring-inset' : ''}`}
              >
                {naming?.id === p.id ? (
                  <div className="px-2 py-1">
                    <input
                      ref={box}
                      value={naming.title}
                      onChange={(e) => setNaming({ id: p.id, title: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') rename()
                        if (e.key === 'Escape') setNaming(null)
                      }}
                      onBlur={rename}
                      className="w-full rounded border border-accent bg-surface px-1.5 py-1 text-sm outline-none"
                    />
                  </div>
                ) : (
                  <Link
                    href={`/p/${p.id}`}
                    onClick={async (e) => {
                      if (active) {
                        e.preventDefault()
                        return
                      }
                      e.preventDefault()
                      await book.flush()
                      router.push(`/p/${p.id}`)
                    }}
                    onDoubleClick={(e) => {
                      e.preventDefault()
                      setNaming({ id: p.id, title: p.title })
                    }}
                    title="두 번 눌러 이름 고치기"
                    className={`flex items-baseline gap-2 border-l-2 px-3 py-2 pr-44 text-sm transition lg:pr-3 ${
                      active ? 'border-accent bg-accent-soft font-semibold text-accent-deep' : 'border-transparent text-ink hover:bg-wash'
                    }`}
                  >
                    <span className="min-w-0 flex-1 font-serif leading-snug">{p.title}</span>
                    <span
                      className={`shrink-0 text-[10px] tabular-nums ${count >= p.target && p.target > 0 ? 'text-ok' : 'text-faint'}`}
                      title={`목표 ${p.target}꼭지`}
                    >
                      {count}/{p.target}
                    </span>
                  </Link>
                )}
                {naming?.id !== p.id && (
                  <span className="absolute top-1/2 right-1 flex -translate-y-1/2 gap-0.5 bg-inherit lg:hidden lg:group-hover/row:flex">
                    <button className={ROW_BTN} title="이름 고치기" onClick={() => setNaming({ id: p.id, title: p.title })}>
                      ✎
                    </button>
                    <button
                      className={`${ROW_BTN} disabled:opacity-30`}
                      disabled={busy || pi === 0}
                      title="위로"
                      onClick={() => start(async () => (await shiftPart(p.id, 'up'), router.refresh()))}
                    >
                      ↑
                    </button>
                    <button
                      className={`${ROW_BTN} disabled:opacity-30`}
                      disabled={busy || pi === parts.length - 1}
                      title="아래로"
                      onClick={() => start(async () => (await shiftPart(p.id, 'down'), router.refresh()))}
                    >
                      ↓
                    </button>
                    <button className={`${ROW_BTN} hover:text-warn`} title="이 부를 지웁니다" onClick={() => removePart(p.id, p.title, count)}>
                      ×
                    </button>
                  </span>
                )}
              </div>

              {active && (
                <ul className="pb-2">
                  {pages.length === 0 && (
                    <li className="px-5 py-2 text-xs leading-relaxed text-faint">
                      아직 꼭지가 없습니다. 아래 «불러오기» 로 원고를 한꺼번에 넣거나 «+ 꼭지» 로 하나씩 씁니다.
                    </li>
                  )}
                  {pages.map((pg) => {
                    const cur = pg.id === currentId
                    const first = pg.question.split('\n')[0]?.trim()
                    return (
                      <li key={pg.id} data-page={pg.id} className={`group/pg relative ${drag?.id === pg.id ? 'opacity-40' : ''}`}>
                        {dropLine?.id === pg.id && (
                          <span
                            aria-hidden
                            className={`pointer-events-none absolute right-2 left-2 z-10 h-0.5 rounded bg-accent ${
                              dropLine.edge === 'top' ? '-top-px' : '-bottom-px'
                            }`}
                          />
                        )}
                        <span
                          onPointerDown={grab(pg.id)}
                          title="끌어서 순서 바꾸기 (다른 부 이름 위에 놓으면 그 부로)"
                          style={{ touchAction: 'none' }}
                          className="absolute top-0 bottom-0 left-2 z-[1] flex w-5 cursor-grab items-center justify-center text-[12px] text-faint select-none hover:text-accent active:cursor-grabbing"
                        >
                          ⠿
                        </span>
                        <button
                          onClick={() => {
                            select(pg.id, true)
                            showMain()
                          }}
                          className={`flex w-full items-center gap-2 py-1.5 pr-8 pl-8 text-left text-[13px] transition ${
                            cur ? 'bg-surface font-medium text-accent' : 'text-ink hover:bg-surface/60'
                          }`}
                        >
                          <span className="w-6 shrink-0 text-right text-[10px] text-faint tabular-nums">{folios[pg.id]}</span>
                          <span
                            title={STATUS_LABEL[pg.status]}
                            className={`size-1.5 shrink-0 rounded-full ${STATUS_DOT[pg.status] ?? 'bg-line-strong'}`}
                          />
                          <span className={`min-w-0 flex-1 truncate ${first ? '' : 'text-faint'}`}>{first || '(물음 없음)'}</span>
                          {!pg.image_id && <span className="shrink-0 text-[10px] text-warn/70" title="그림 없음">□</span>}
                        </button>
                        <button
                          onClick={() => askRemove(book, pg)}
                          title="이 꼭지 지우기"
                          aria-label="이 꼭지 지우기"
                          className="absolute top-0 right-1 bottom-0 z-[1] px-1.5 text-sm text-faint opacity-0 transition group-hover/pg:opacity-100 hover:text-warn focus:opacity-100 max-lg:opacity-100"
                        >
                          ×
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )
        })}
      </div>

      <div className="sticky bottom-0 border-t border-line bg-surface/95 backdrop-blur">
        <div className="flex gap-1.5 p-2 pb-1">
          <button
            onClick={() => void book.addPage(null)}
            className="flex-1 rounded-lg border border-dashed border-line px-2 py-2 text-sm text-muted transition hover:border-accent/50 hover:text-accent"
          >
            + 꼭지
          </button>
          <button
            onClick={onImport}
            className="glaze flex-1 rounded-lg bg-accent px-2 py-2 text-sm text-white transition hover:bg-accent-deep"
          >
            불러오기
          </button>
        </div>
        <button onClick={addPart} disabled={busy} className="block w-full px-3 pb-1 text-left text-xs text-muted transition hover:text-accent">
          + 부 추가
        </button>
        <Link href={`/export?part=${part.id}`} className="block px-3 pb-2.5 text-xs text-muted transition hover:text-accent">
          내보내기 · 내려받기 (PDF · 워드 · 그림 …)
        </Link>
      </div>
    </div>
  )
}
