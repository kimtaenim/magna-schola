'use client'

import { bookFont, isRecto, paragraphs, type Layout } from '@/lib/book'
import { fileUrl, type Page } from '@/lib/types'
import { figSize } from '@/lib/fig-fit'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ParaEditor } from './para-editor'

/** 판형 설정을 CSS 변수로. 쪽 하나에 걸면 그 안이 모두 따른다. */
export function layoutVars(l: Layout, scale = 100): React.CSSProperties {
  return {
    '--w': l.width,
    '--h': l.height,
    '--top': l.top,
    '--bottom': l.bottom,
    '--inner': l.inner,
    '--outer': l.outer,
    '--fs': l.fontSize,
    '--tr': l.tracking,
    '--lh': l.lineHeight,
    '--indent': l.indent,
    '--pgap': l.paraGap,
    '--qw': l.questionBold ? 600 : 400,
    '--qfs': l.questionSize > 0 ? `${l.questionSize}pt` : '1em',
    '--gap': l.imageGap,
    '--wb': l.keepAll ? 'keep-all' : 'normal',
    '--ta': l.justify ? 'justify' : 'left',
    '--qindent': l.questionIndent ? `${l.indent}em` : '0',
    '--scale': scale,
    '--bf': `${bookFont(l.fontName).css}, var(--font-serif)`,
  } as React.CSSProperties
}

/** 읽기 전용 쪽 — 인쇄·내보내기·훑어보기 */
export function StaticPage({
  page,
  layout,
  folio,
  screen = true,
  current = false,
  chapter = '',
}: {
  page: Pick<Page, 'question' | 'answer' | 'image_id' | 'caption' | 'image_scale'>
  layout: Layout
  folio: number
  /** 부(챕터) 제목 — 홀수 쪽 아래에 */
  chapter?: string
  screen?: boolean
  current?: boolean
}) {
  const recto = isRecto(folio)
  return (
    <div
      className={`bp ${recto ? 'recto' : 'verso'} ${screen ? 'bp-screen' : ''} ${current ? 'bp-current' : ''}`}
      style={layoutVars(layout, page.image_scale)}
    >
      <div className="bp-body">
        <div className="bp-q">
          {paragraphs(page.question).map((t, i) => (
            <p key={i} className="bp-p">
              {t}
            </p>
          ))}
        </div>
        <div className={`bp-fig ${page.image_id ? '' : 'bp-noimg'}`}>
          {page.image_id && (
            <>
              <FigImg src={fileUrl(page.image_id)} alt={page.caption} scale={page.image_scale} />
              {page.caption.trim() && <div className="bp-cap">{page.caption}</div>}
            </>
          )}
        </div>
        <div className="bp-a">
          {paragraphs(page.answer).map((t, i) => (
            <p key={i} className="bp-p">
              {t}
            </p>
          ))}
        </div>
      </div>
      <RunningFoot layout={layout} folio={folio} chapter={chapter} />
    </div>
  )
}

/** 부 제목 쪽 */
export function OpenerPage({
  title,
  subtitle,
  layout,
  folio,
  screen = true,
}: {
  title: string
  subtitle: string
  layout: Layout
  folio: number
  screen?: boolean
}) {
  return (
    <div className={`bp bp-opener ${isRecto(folio) ? 'recto' : 'verso'} ${screen ? 'bp-screen' : ''}`} style={layoutVars(layout)}>
      <div className="bp-body">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
    </div>
  )
}

/** 고칠 수 있는 쪽 — 화면에서 보는 그대로 고친다 */
export function EditablePage({
  page,
  layout,
  folio,
  current,
  onChange,
  onFocus,
  onPickImage,
  onDropImage,
  onFit,
  chapter = '',
}: {
  page: Page
  layout: Layout
  folio: number
  current: boolean
  onChange: (patch: Partial<Page>) => void
  onFocus: () => void
  onPickImage: () => void
  onDropImage: (file: File) => void
  onFit?: (fit: { overPx: number; textPx: number; linePx: number }) => void
  /** 부(챕터) 제목 — 홀수 쪽 아래에 */
  chapter?: string
}) {
  const body = useRef<HTMLDivElement>(null)
  const fitRef = useRef(onFit)
  useEffect(() => {
    fitRef.current = onFit
  })
  const [over, setOver] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [capOpen, setCapOpen] = useState(page.caption !== '')
  const showCap = capOpen || page.caption !== ''
  const recto = isRecto(folio)

  // 넘침 — 글이 판면보다 길면 빨간 테두리
  useEffect(() => {
    const el = body.current
    if (!el) return
    const check = () => {
      const overPx = el.scrollHeight - el.clientHeight
      setOver(overPx > 2)
      const q = el.querySelector<HTMLElement>('.bp-q')
      const a = el.querySelector<HTMLElement>('.bp-a')
      fitRef.current?.({
        overPx: Math.max(0, overPx),
        textPx: (q?.offsetHeight ?? 0) + (a?.offsetHeight ?? 0),
        linePx: parseFloat(getComputedStyle(el).lineHeight) || 1,
      })
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    el.querySelectorAll('.bp-q, .bp-a').forEach((c) => ro.observe(c))
    return () => ro.disconnect()
  }, [page.image_id, layout])

  const pickFile = (dt: DataTransfer | null) => {
    const f = dt ? Array.from(dt.files).find((x) => x.type.startsWith('image/')) : undefined
    return f ?? null
  }

  return (
    <div
      className={`bp bp-screen bp-edit ${recto ? 'recto' : 'verso'} ${current ? 'bp-current' : ''} ${over ? 'bp-over' : ''}`}
      style={layoutVars(layout, page.image_scale)}
      onFocusCapture={onFocus}
      onMouseDown={onFocus}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.items).some((i) => i.type.startsWith('image/'))) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        const f = pickFile(e.dataTransfer)
        setDragging(false)
        if (f) {
          e.preventDefault()
          onDropImage(f)
        }
      }}
      onPaste={(e) => {
        const f = pickFile(e.clipboardData)
        if (f) {
          e.preventDefault()
          e.stopPropagation()
          onDropImage(f)
        }
      }}
    >
      <div ref={body} className="bp-body">
        <div className="bp-q">
          <ParaEditor value={page.question} onChange={(v) => onChange({ question: v })} placeholder="물음" />
        </div>

        <div className={`bp-fig ${page.image_id ? '' : 'bp-noimg'} group/fig`}>
          {page.image_id ? (
            <>
              <FigImg src={fileUrl(page.image_id)} alt={page.caption} scale={page.image_scale} draggable={false} />
              <ImageTools
                  scale={page.image_scale}
                  hasCaption={showCap}
                  onScale={(s) => onChange({ image_scale: s })}
                  onReplace={onPickImage}
                  onRemove={() => onChange({ image_id: null })}
                  onCaption={() => {
                    if (showCap) onChange({ caption: '' })
                    setCapOpen(!showCap)
                  }}
                />
              {showCap && (
                <ParaEditor
                  value={page.caption}
                  onChange={(v) => onChange({ caption: v.replace(/\n/g, ' ') })}
                  className="bp-cap"
                  placeholder="그림 설명"
                />
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onPickImage}
              className="no-print flex h-[18mm] w-full items-center justify-center rounded border border-dashed
                         border-line-strong font-sans text-[11px] text-faint transition hover:border-accent hover:text-accent"
              style={{ fontSize: '8pt', textIndent: 0 }}
            >
              그림 넣기 — 눌러 고르거나, 끌어 놓거나, 붙여넣기
            </button>
          )}
        </div>

        <div className="bp-a">
          <ParaEditor value={page.answer} onChange={(v) => onChange({ answer: v })} placeholder="답" />
        </div>
      </div>
      <RunningFoot layout={layout} folio={folio} chapter={chapter} />
      {dragging && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-accent/10 font-sans text-sm text-accent">
          여기에 놓으면 이 쪽의 그림이 됩니다
        </div>
      )}
      {over && (
        <div className="no-print absolute -bottom-6 left-0 font-sans text-[11px] text-warn">
          글이 판면을 넘칩니다 — 줄이거나 그림을 작게
        </div>
      )}
    </div>
  )
}

function ImageTools({
  scale,
  hasCaption,
  onScale,
  onReplace,
  onRemove,
  onCaption,
}: {
  scale: number
  hasCaption: boolean
  onScale: (s: number) => void
  onReplace: () => void
  onRemove: () => void
  onCaption: () => void
}) {
  const btn =
    'rounded bg-surface/95 px-1.5 py-0.5 text-[11px] text-muted shadow-sm ring-1 ring-line transition hover:text-accent'
  return (
    <div
      className="no-print absolute top-1 right-1 z-10 hidden flex-wrap justify-end gap-1 font-sans group-hover/fig:flex group-focus-within/fig:flex [@media(hover:none)]:flex"
      style={{ textIndent: 0, lineHeight: 1.4 }}
    >
      <button type="button" className={btn} title="그림 작게" onClick={() => onScale(Math.max(20, scale - 10))}>
        −
      </button>
      <span className={`${btn} tabular-nums`}>{scale}%</span>
      <button type="button" className={btn} title="그림 크게" onClick={() => onScale(Math.min(100, scale + 10))}>
        +
      </button>
      <button type="button" className={btn} onClick={onCaption}>
        {hasCaption ? '설명 빼기' : '설명 달기'}
      </button>
      <button type="button" className={btn} onClick={onReplace} title="다른 그림으로 — 그림 위에 새 그림을 끌어 놓거나 붙여 넣어도 됩니다">
        그림 바꾸기
      </button>
      <button type="button" className={`${btn} hover:!text-warn`} onClick={onRemove}>
        빼기
      </button>
    </div>
  )
}

/**
 * 그림 칸 안의 그림 — 제 비율 그대로 칸에 맞춘다 (lib/fig-fit.ts).
 * 재기 전(처음 그릴 때)에는 CSS 의 max-width/max-height 로 대강 놓인다.
 */
function FigImg({ src, alt, scale, draggable }: { src: string; alt: string; scale: number; draggable?: boolean }) {
  const ref = useRef<HTMLImageElement>(null)
  const [style, setStyle] = useState<CSSProperties | undefined>(undefined)

  useLayoutEffect(() => {
    const img = ref.current
    const fig = img?.parentElement
    if (!img || !fig) return
    const fit = () => {
      const fr = fig.getBoundingClientRect()
      // 그림 밑에 붙는 설명 칸 — 그림 아래 끝에서 설명 아래 끝까지
      const cap = fig.querySelector<HTMLElement>(':scope > .bp-cap')
      const capBlock = cap ? Math.max(0, cap.getBoundingClientRect().bottom - img.getBoundingClientRect().bottom) : 0
      const r = figSize(fr, capBlock, { width: img.naturalWidth, height: img.naturalHeight }, scale)
      if (!r) return
      setStyle((prev) => {
        const w = `${r.widthPct.toFixed(2)}%`
        if (prev?.width === w) return prev
        return {
          width: w,
          height: 'auto',
          aspectRatio: `${img.naturalWidth} / ${img.naturalHeight}`,
          maxWidth: 'none',
          maxHeight: 'none',
          flex: 'none',
        }
      })
    }
    fit()
    img.addEventListener('load', fit)
    const ro = new ResizeObserver(fit)
    ro.observe(fig)
    const cap = fig.querySelector(':scope > .bp-cap')
    if (cap) ro.observe(cap)
    return () => {
      img.removeEventListener('load', fit)
      ro.disconnect()
    }
  }, [src, scale])

  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={src} alt={alt} draggable={draggable} style={style} />
}

/** 쪽 아래 — 쪽 번호와 책 제목(짝수 쪽) · 부 제목(홀수 쪽). 머리말을 끄면 쪽 번호만 가운데 */
export function RunningFoot({ layout, folio, chapter }: { layout: Layout; folio: number; chapter: string }) {
  if (!layout.runningFoot) return layout.folio ? <div className="bp-folio">{folio}</div> : null
  const recto = isRecto(folio)
  const title = recto ? chapter : layout.bookTitle
  const n = layout.folio ? <span className="bp-foot-n">{folio}</span> : null
  const t = title ? <span className="bp-foot-t">{title}</span> : null
  return <div className="bp-foot">{recto ? <>{t}{n}</> : <>{n}{t}</>}</div>
}
