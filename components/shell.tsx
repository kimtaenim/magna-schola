'use client'

import { useCallback, useEffect, useState } from 'react'

/**
 * 데스크탑: [목차][쪽][곁칸] 세 칸. 경계를 끌어 폭을 바꾸고, 폭은 기억한다 (Scribimus 와 같은 틀).
 * 폰: 아래 탭으로 한 칸씩. 세 칸 모두 마운트해 둔 채 감추기만 한다 — 쓰던 글과 스크롤이 살아 있게.
 */
type Key = 'outline' | 'main' | 'side'

const LIMITS = {
  outline: { min: 180, max: 420, initial: 250 },
  side: { min: 260, max: 720, initial: 340 },
}

function load(key: string, fallback: number) {
  try {
    const n = Number(localStorage.getItem(key))
    return localStorage.getItem(key) !== null && Number.isFinite(n) ? n : fallback
  } catch {
    return fallback
  }
}
function save(key: string, v: number) {
  try {
    localStorage.setItem(key, String(v))
  } catch {}
}

export function Shell({
  outline,
  main,
  side,
  title,
}: {
  outline: React.ReactNode
  main: React.ReactNode
  side: React.ReactNode
  title: string
}) {
  const [outlineW, setOutlineW] = useState(LIMITS.outline.initial)
  const [sideW, setSideW] = useState(LIMITS.side.initial)
  const [outlineOpen, setOutlineOpen] = useState(true)
  const [sideOpen, setSideOpen] = useState(true)
  const [tab, setTab] = useState<Key>('main')

  useEffect(() => {
    const h = (e: Event) => setTab((e as CustomEvent<Key>).detail)
    window.addEventListener('ms:tab', h)
    return () => window.removeEventListener('ms:tab', h)
  }, [])

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    setOutlineW(load('ms.outline', LIMITS.outline.initial))
    setSideW(load('ms.side', LIMITS.side.initial))
    setOutlineOpen(load('ms.outlineOpen', 1) === 1)
    setSideOpen(load('ms.sideOpen', 1) === 1)
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect */

  const drag = useCallback(
    (which: 'outline' | 'side') => (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault()
      const handle = e.currentTarget
      handle.setPointerCapture(e.pointerId)
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
      const clamp = (n: number, l: { min: number; max: number }) => Math.min(l.max, Math.max(l.min, n))
      const move = (ev: PointerEvent) => {
        if (which === 'outline') setOutlineW(clamp(ev.clientX, LIMITS.outline))
        else setSideW(clamp(window.innerWidth - ev.clientX, LIMITS.side))
      }
      const up = () => {
        handle.releasePointerCapture(e.pointerId)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        handle.removeEventListener('pointermove', move)
        handle.removeEventListener('pointerup', up)
        setOutlineW((w) => (save('ms.outline', w), w))
        setSideW((w) => (save('ms.side', w), w))
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', up)
    },
    [],
  )

  const toggle = (which: 'outline' | 'side') => {
    if (which === 'outline')
      setOutlineOpen((v) => {
        save('ms.outlineOpen', v ? 0 : 1)
        return !v
      })
    else
      setSideOpen((v) => {
        save('ms.sideOpen', v ? 0 : 1)
        return !v
      })
  }

  // 한 벌만 그린다 — 쪽 편집기가 두 벌이면 상태와 스크롤이 갈린다.
  // 폰에서는 각 칸이 화면을 통째로 덮고 탭으로 보일 칸만 고른다.
  const pane = (k: Key) => (tab === k ? '' : 'max-lg:invisible max-lg:pointer-events-none')
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1">
        {outlineOpen ? (
          <aside
            className={`max-lg:absolute max-lg:inset-0 max-lg:z-10 relative min-w-0 shrink-0 overflow-y-auto border-r border-line bg-wash lg:w-[var(--pw)] ${pane('outline')}`}
            style={{ '--pw': `${outlineW}px` } as React.CSSProperties}
          >
            {outline}
            <Toggle label="«" title="목차 접기" onClick={() => toggle('outline')} className="absolute top-2 right-2 z-20 max-lg:hidden" />
          </aside>
        ) : (
          <div className="hidden w-8 shrink-0 flex-col items-center border-r border-line bg-wash pt-2 lg:flex">
            <Toggle label="»" title="목차 펴기" onClick={() => toggle('outline')} />
          </div>
        )}
        {outlineOpen && <ColHandle onPointerDown={drag('outline')} />}

        <section className={`max-lg:absolute max-lg:inset-0 relative flex min-w-0 flex-1 flex-col overflow-hidden ${pane('main')}`}>
          {main}
        </section>

        {sideOpen && <ColHandle onPointerDown={drag('side')} />}
        {sideOpen ? (
          <aside
            className={`max-lg:absolute max-lg:inset-0 max-lg:z-10 relative flex min-w-0 shrink-0 flex-col border-l border-line bg-wash lg:w-[var(--pw)] ${pane('side')}`}
            style={{ '--pw': `${sideW}px` } as React.CSSProperties}
          >
            {side}
            <Toggle label="»" title="곁칸 접기" onClick={() => toggle('side')} className="absolute top-2 right-2 z-20 max-lg:hidden" />
          </aside>
        ) : (
          <div className="hidden w-8 shrink-0 flex-col items-center border-l border-line bg-wash pt-2 lg:flex">
            <Toggle label="«" title="곁칸 펴기 — 복사 · 이력 · 판형" onClick={() => toggle('side')} />
          </div>
        )}
      </div>

      <nav className="grid shrink-0 grid-cols-3 border-t border-line bg-surface lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {(
          [
            ['outline', '목차'],
            ['main', title || '쪽'],
            ['side', '복사 · 판형'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => {
              // 폰에서 접혀 있던 칸은 탭을 누르면 편다
              if (k === 'outline' && !outlineOpen) toggle('outline')
              if (k === 'side' && !sideOpen) toggle('side')
              setTab(k)
            }}
            className={`truncate px-2 py-3 text-sm transition ${tab === k ? 'font-medium text-accent' : 'text-muted'}`}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  )
}

function Toggle({ label, title, onClick, className = '' }: { label: string; title: string; onClick: () => void; className?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`rounded-md border border-line bg-surface px-1.5 text-[15px] leading-6 text-accent transition hover:border-accent hover:bg-accent-soft ${className}`}
    >
      {label}
    </button>
  )
}

function ColHandle(props: React.ComponentProps<'div'>) {
  return (
    <div role="separator" aria-orientation="vertical" className="relative hidden w-px lg:block shrink-0 cursor-col-resize bg-line" {...props}>
      <div className="absolute inset-y-0 -left-1.5 w-3.5 transition hover:bg-accent/20" />
    </div>
  )
}
