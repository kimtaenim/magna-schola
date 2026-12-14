'use client'

import { createPage, deletePage, movePage, saveLayout, savePage, shiftPage, type PagePatch } from '@/app/actions'
import { folioMap, type Layout } from '@/lib/book'
import { uploadImage } from '@/lib/image'
import type { Page, PageLine, PartRow } from '@/lib/types'
import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

export type SaveState = 'clean' | 'dirty' | 'saving' | 'saved' | 'error'

/** 쪽이 판면에 얼마나 차는지 (화면에서 잰 값). 클로드에게 «몇 자로 줄여라» 를 정할 때 쓴다 */
export interface Fit {
  overPx: number
  textPx: number
  linePx: number
}

interface Book {
  parts: PartRow[]
  part: PartRow
  lines: PageLine[]
  pages: Page[]
  layout: Layout
  setLayout: (l: Layout) => void
  folios: Record<string, number>
  openerFolio: number | null
  currentId: string | null
  select: (id: string, scroll?: boolean) => void
  update: (id: string, patch: Partial<Page>) => void
  setImage: (id: string, file: File) => Promise<void>
  uploading: Record<string, boolean>
  addPage: (afterId: string | null | 'start') => Promise<void>
  removePage: (id: string) => Promise<void>
  shift: (id: string, dir: 'up' | 'down') => Promise<void>
  moveTo: (id: string, partId: string, beforeId: string | null, afterId: string | null) => Promise<void>
  saveState: SaveState
  flush: () => Promise<void>
  register: (id: string, el: HTMLElement | null) => void
  refresh: () => void
  fits: Record<string, Fit>
  setFit: (id: string, fit: Fit) => void
  /** 불러오기로 넣은 꼭지를 새로 고침을 기다리지 않고 바로 그린다 */
  addImported: (list: Page[], replace: boolean) => void
  notice: string | null
  setNotice: (text: string | null) => void
}

const Ctx = createContext<Book | null>(null)

export function useBook() {
  const b = useContext(Ctx)
  if (!b) throw new Error('BookProvider 밖')
  return b
}

const PATCH_KEYS: (keyof PagePatch)[] = ['question', 'answer', 'caption', 'image_id', 'image_scale', 'status', 'note']

export function BookProvider({
  parts,
  partId,
  lines,
  pages: serverPages,
  layout: serverLayout,
  children,
}: {
  parts: PartRow[]
  partId: string
  lines: PageLine[]
  pages: Page[]
  layout: Layout
  children: React.ReactNode
}) {
  const router = useRouter()
  const part = parts.find((p) => p.id === partId)!

  // 아직 서버에 안 올라간 고침 — 서버가 목록을 다시 보내와도 이건 살린다
  const pending = useRef(new Map<string, PagePatch>())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const [saveState, setSaveState] = useState<SaveState>('clean')
  const inflight = useRef(0)

  const merge = useCallback(
    (list: Page[]) =>
      list.map((p) => {
        const local = pending.current.get(p.id)
        return local ? { ...p, ...local } : p
      }),
    [],
  )

  const [pages, setPages] = useState<Page[]>(serverPages)
  const [seen, setSeen] = useState(serverPages)
  if (seen !== serverPages) {
    setSeen(serverPages)
    // 갱신 함수로 넘긴다 — 아직 안 올라간 고침(ref)은 그릴 때가 아니라 상태를 바꿀 때 읽는다
    setPages(() => merge(serverPages))
  }

  const [layout, setLayoutState] = useState(serverLayout)
  const [seenLayout, setSeenLayout] = useState(serverLayout)
  if (seenLayout !== serverLayout) {
    setSeenLayout(serverLayout)
    setLayoutState(serverLayout)
  }
  const layoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const setLayout = useCallback((l: Layout) => {
    setLayoutState(l)
    if (layoutTimer.current) clearTimeout(layoutTimer.current)
    layoutTimer.current = setTimeout(() => void saveLayout(l), 600)
  }, [])

  const [currentId, setCurrentId] = useState<string | null>(serverPages[0]?.id ?? null)
  const els = useRef(new Map<string, HTMLElement>())
  const register = useCallback((id: string, el: HTMLElement | null) => {
    if (el) els.current.set(id, el)
    else els.current.delete(id)
  }, [])
  const select = useCallback((id: string, scroll = false) => {
    setCurrentId(id)
    if (scroll) els.current.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  // 주소 끝의 #쪽id 로 들어오면 그 쪽으로
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (id && pages.some((p) => p.id === id)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCurrentId(id)
      setTimeout(() => els.current.get(id)?.scrollIntoView({ block: 'center' }), 50)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = useCallback(async (id: string) => {
    const patch = pending.current.get(id)
    if (!patch) return
    pending.current.delete(id)
    inflight.current++
    setSaveState('saving')
    try {
      const r = await savePage(id, patch)
      inflight.current--
      if ('error' in r) throw new Error(r.error)
      if (pending.current.size === 0 && inflight.current === 0) setSaveState('saved')
    } catch {
      inflight.current--
      // 다시 보낼 수 있게 되돌려 둔다
      pending.current.set(id, { ...patch, ...(pending.current.get(id) ?? {}) })
      setSaveState('error')
    }
  }, [])

  const update = useCallback(
    (id: string, patch: Partial<Page>) => {
      setPages((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)))
      const clean: PagePatch = {}
      for (const k of PATCH_KEYS) if (k in patch) (clean as Record<string, unknown>)[k] = patch[k]
      if (Object.keys(clean).length === 0) return
      pending.current.set(id, { ...(pending.current.get(id) ?? {}), ...clean })
      setSaveState('dirty')
      const t = timers.current.get(id)
      if (t) clearTimeout(t)
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id)
          void send(id)
        }, 700),
      )
    },
    [send],
  )

  const flush = useCallback(async () => {
    for (const t of timers.current.values()) clearTimeout(t)
    timers.current.clear()
    await Promise.all([...pending.current.keys()].map((id) => send(id)))
  }, [send])

  // 저장이 안 된 채 나가려 하면 붙잡는다
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (pending.current.size > 0 || inflight.current > 0) {
        e.preventDefault()
        void flush()
      }
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [flush])

  const [uploading, setUploading] = useState<Record<string, boolean>>({})
  const setImage = useCallback(
    async (id: string, file: File) => {
      setUploading((u) => ({ ...u, [id]: true }))
      const r = await uploadImage(file)
      setUploading((u) => ({ ...u, [id]: false }))
      if ('error' in r) {
        alert(r.error)
        return
      }
      update(id, { image_id: r.id, image_w: r.width, image_h: r.height })
    },
    [update],
  )

  const refresh = useCallback(() => router.refresh(), [router])

  const [fits, setFits] = useState<Record<string, Fit>>({})
  const setFit = useCallback((id: string, fit: Fit) => {
    setFits((m) => {
      const old = m[id]
      if (old && Math.abs(old.overPx - fit.overPx) < 2 && Math.abs(old.textPx - fit.textPx) < 2) return m
      return { ...m, [id]: fit }
    })
  }, [])

  const addPage = useCallback(
    async (afterId: string | null | 'start') => {
      await flush()
      const p = await createPage(partId, afterId)
      setPages((list) => {
        if (afterId === null) return [...list, p]
        if (afterId === 'start') return [p, ...list]
        const i = list.findIndex((x) => x.id === afterId)
        return [...list.slice(0, i + 1), p, ...list.slice(i + 1)]
      })
      setCurrentId(p.id)
      setTimeout(() => {
        const el = els.current.get(p.id)
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el?.querySelector<HTMLElement>('.bp-q .bp-p')?.focus()
      }, 80)
      router.refresh()
    },
    [flush, partId, router],
  )

  const [notice, setNotice] = useState<string | null>(null)
  const addImported = useCallback(
    (list: Page[], replace: boolean) => {
      if (list.length === 0) return
      setPages((cur) => {
        const keep = replace ? [] : cur.filter((p) => !list.some((x) => x.id === p.id))
        return [...keep, ...list].sort((a, b) => a.position - b.position)
      })
      setCurrentId(list[0].id)
      setTimeout(() => els.current.get(list[0].id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
    },
    [],
  )

  const removePage = useCallback(
    async (id: string) => {
      pending.current.delete(id)
      setPages((list) => list.filter((p) => p.id !== id))
      await deletePage(id)
      router.refresh()
    },
    [router],
  )

  const shift = useCallback(
    async (id: string, dir: 'up' | 'down') => {
      setPages((list) => {
        const i = list.findIndex((p) => p.id === id)
        const j = dir === 'up' ? i - 1 : i + 1
        if (i < 0 || j < 0 || j >= list.length) return list
        const next = [...list]
        ;[next[i], next[j]] = [next[j], next[i]]
        return next
      })
      await flush()
      await shiftPage(id, dir)
      router.refresh()
    },
    [flush, router],
  )

  const moveTo = useCallback(
    async (id: string, toPart: string, beforeId: string | null, afterId: string | null) => {
      await flush()
      setPages((list) => {
        const me = list.find((p) => p.id === id)
        if (!me) return list
        const rest = list.filter((p) => p.id !== id)
        if (toPart !== partId) return rest
        const at = afterId ? rest.findIndex((p) => p.id === afterId) : rest.length
        return [...rest.slice(0, at), me, ...rest.slice(at)]
      })
      await movePage(id, toPart, beforeId, afterId)
      router.refresh()
    },
    [flush, partId, router],
  )

  // 쪽 번호: 다른 부는 서버 목록, 이 부는 지금 화면의 순서로
  const { folios, openerFolio } = useMemo(() => {
    const byPart: Record<string, { id: string }[]> = {}
    for (const l of lines) (byPart[l.part_id] ??= []).push(l)
    byPart[partId] = pages
    const m = folioMap(parts, byPart, layout)
    return { folios: m.pages, openerFolio: m.openers[partId] ?? null }
  }, [lines, pages, parts, partId, layout])

  const value: Book = {
    parts,
    part,
    lines,
    pages,
    layout,
    setLayout,
    folios,
    openerFolio,
    currentId,
    select,
    update,
    setImage,
    uploading,
    addPage,
    removePage,
    shift,
    moveTo,
    saveState,
    flush,
    register,
    refresh,
    fits,
    setFit,
    addImported,
    notice,
    setNotice,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** 꼭지 지우기 — 확인을 받고 지운다 (쪽 머리 · 목차 · 머리줄이 함께 쓴다) */
export function askRemove(book: { removePage: (id: string) => Promise<void>; folios: Record<string, number> }, page: Page) {
  const first = page.question.split('\n')[0]?.trim() || '(빈 꼭지)'
  if (confirm(`${book.folios[page.id] ?? ''}쪽 «${first.slice(0, 30)}» 꼭지를 지웁니다. 되돌릴 수 없습니다.`)) void book.removePage(page.id)
}
