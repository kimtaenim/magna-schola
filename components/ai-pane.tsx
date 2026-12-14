'use client'

import { aiCaption, aiCheckPart, aiReview, aiShorten, aiStatus } from '@/app/ai-actions'
import type { CheckOut, Issue, ReviewOut, ShortenOut } from '@/lib/ai-prompts'
import type { Page } from '@/lib/types'
import { useEffect, useState } from 'react'
import { useBook } from './book-context'

/**
 * 클로드 칸 — 다섯 도우미 중 넷이 여기 있다 (원고 나누기는 «불러오기» 안에).
 * 클로드는 제안만 한다. 원고에 들어가는 것은 사람이 «바꾸기» · «넣기» 를 누를 때뿐이다.
 */

type Busy = 'review' | 'shorten' | 'caption' | 'check' | null

const KIND_COLOR: Record<string, string> = {
  맞춤법: 'bg-warn/10 text-warn',
  띄어쓰기: 'bg-warn/10 text-warn',
  문장: 'bg-accent-soft text-accent',
  문체: 'bg-accent-soft text-accent',
  표기: 'bg-accent-soft text-accent',
  흐름: 'bg-ok/10 text-ok',
  중복: 'bg-ok/10 text-ok',
  사실: 'bg-sunk text-ink',
}

/** 원문에서 그 대목을 한 번 바꾼다. 못 찾으면 null */
function replaceOnce(text: string, quote: string, suggestion: string) {
  if (!quote) return null
  const i = text.indexOf(quote)
  if (i < 0) return null
  return text.slice(0, i) + suggestion + text.slice(i + quote.length)
}

function without<T>(m: Record<string, T>, key: string) {
  const next = { ...m }
  delete next[key]
  return next
}

const noSpace = (s: string) => s.replace(/\s/g, '').length

export function AiPane() {
  const book = useBook()
  const page = book.pages.find((p) => p.id === book.currentId) ?? null
  const folio = page ? book.folios[page.id] : 0
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState<string | null>(null)
  const [reviews, setReviews] = useState<Record<string, ReviewOut>>({})
  const [done, setDone] = useState<Record<string, boolean>>({})
  const [shorts, setShorts] = useState<Record<string, ShortenOut & { target: number }>>({})
  const [captions, setCaptions] = useState<Record<string, string[]>>({})
  const [checks, setChecks] = useState<Record<string, CheckOut>>({})

  useEffect(() => {
    void aiStatus().then((s) => setConfigured(s.configured))
  }, [])

  const run = async <T,>(kind: Busy, fn: () => Promise<{ data: T } | { error: string }>, ok: (d: T) => void) => {
    setBusy(kind)
    setError(null)
    try {
      const r = await fn()
      if ('error' in r) setError(r.error)
      else ok(r.data)
    } catch (e) {
      setError(e instanceof Error ? e.message : '클로드를 부르지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }

  const fit = page ? book.fits[page.id] : undefined
  const overLines = fit && fit.overPx > 2 ? Math.ceil(fit.overPx / fit.linePx) : 0

  const shorten = (p: Page) => {
    // 넘친 줄 + 그림 자리를 위해 3줄 더 덜어 낸 만큼의 비율. 넘치지 않으면 85%
    const f = book.fits[p.id]
    let ratio = 0.85
    if (f && f.overPx > 2 && f.textPx > 0) ratio = (f.textPx - f.overPx - 3 * f.linePx) / f.textPx
    ratio = Math.min(0.92, Math.max(0.4, ratio))
    const target = Math.floor((noSpace(p.question) + noSpace(p.answer)) * ratio)
    return run('shorten', () => aiShorten({ question: p.question, answer: p.answer, targetChars: target }), (d) =>
      setShorts((m) => ({ ...m, [p.id]: { ...d, target } })),
    )
  }

  const applyIssue = (p: Page, key: string, it: Pick<Issue, 'field' | 'quote' | 'suggestion'>) => {
    const next = replaceOnce(p[it.field], it.quote, it.suggestion)
    if (next === null) return
    book.update(p.id, { [it.field]: next })
    setDone((d) => ({ ...d, [key]: true }))
  }

  const btn =
    'rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink transition hover:border-accent hover:text-accent disabled:opacity-40'

  if (configured === false) {
    return (
      <div className="rounded-xl border border-line bg-surface p-4 text-sm leading-relaxed text-muted">
        <p className="font-bold text-ink">클로드 키가 아직 없습니다</p>
        <p className="mt-2">
          베르셀 → Settings → Environment Variables 에 <code className="text-ink">ANTHROPIC_API_KEY</code> 를 넣고 다시 배포(Redeploy)하세요. 키는
          console.anthropic.com 의 API Keys 에서 만듭니다.
        </p>
      </div>
    )
  }

  const review = page ? reviews[page.id] : undefined
  const short = page ? shorts[page.id] : undefined
  const caps = page ? captions[page.id] : undefined
  const check = checks[book.part.id]
  const folioToPage = Object.fromEntries(book.pages.map((p) => [book.folios[p.id], p]))

  return (
    <div className="space-y-5">
      <p className="text-[11px] leading-relaxed text-faint">
        클로드(Opus 5.5)는 제안만 합니다 — 원고는 «바꾸기» · «넣기» 를 눌러야 바뀝니다. 누를 때마다 요금이 듭니다.
      </p>
      {error && <p className="rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">{error}</p>}

      {/* ---------------------------------------------- 이 쪽 */}
      <section>
        <h3 className="pane-title mb-2">이 쪽{page ? ` — ${folio}쪽` : ''}</h3>
        {!page ? (
          <p className="text-sm text-faint">쪽을 하나 누르세요.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              <button className={btn} disabled={!!busy} onClick={() => run('review', () => aiReview(page), (d) => setReviews((m) => ({ ...m, [page.id]: d })))}>
                {busy === 'review' ? '읽는 중…' : '검토 · 교정'}
              </button>
              <button
                className={`${btn} ${overLines ? '!border-warn !text-warn' : ''}`}
                disabled={!!busy || !page.answer.trim()}
                onClick={() => void shorten(page)}
                title={overLines ? `판면을 ${overLines}줄쯤 넘칩니다` : '넘치지 않아도 15% 쯤 줄입니다'}
              >
                {busy === 'shorten' ? '줄이는 중…' : overLines ? `넘침 줄이기 (${overLines}줄)` : '줄이기'}
              </button>
              <button
                className={btn}
                disabled={!!busy || !page.image_id}
                title={page.image_id ? '' : '그림이 있어야 합니다'}
                onClick={() =>
                  run('caption', () => aiCaption({ imageId: page.image_id!, question: page.question, answer: page.answer }), (d) =>
                    setCaptions((m) => ({ ...m, [page.id]: d.captions })),
                  )
                }
              >
                {busy === 'caption' ? '보는 중…' : '그림 설명 초안'}
              </button>
            </div>

            {short && (
              <div className="mt-3 rounded-lg border border-accent/40 bg-surface p-3">
                <p className="text-[11px] text-muted">
                  {noSpace(page.question) + noSpace(page.answer)}자 → <b className="text-accent">{noSpace(short.question) + noSpace(short.answer)}자</b> (목표{' '}
                  {short.target}자, 공백 빼고)
                </p>
                <p className="mt-1 text-xs text-muted">{short.note}</p>
                <div className="mt-2 max-h-72 overflow-y-auto rounded bg-wash p-2 font-serif text-[13px] leading-relaxed">
                  <p className="font-semibold whitespace-pre-wrap">{short.question}</p>
                  <p className="mt-2 whitespace-pre-wrap">{short.answer}</p>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <button
                    className="rounded-md bg-accent px-3 py-1 text-xs text-white"
                    onClick={() => {
                      book.update(page.id, { question: short.question, answer: short.answer })
                      setShorts((m) => without(m, page.id))
                    }}
                  >
                    넣기
                  </button>
                  <button
                    className="rounded-md px-3 py-1 text-xs text-muted hover:text-warn"
                    onClick={() =>
                      setShorts((m) => without(m, page.id))
                    }
                  >
                    버리기
                  </button>
                </div>
                <p className="mt-1 text-[10px] text-faint">넣은 뒤에도 «이력» 에서 앞 글로 되돌릴 수 있습니다.</p>
              </div>
            )}

            {caps && (
              <div className="mt-3 space-y-1">
                <p className="text-[11px] text-muted">눌러서 그림 설명으로 넣기</p>
                {caps.map((c, i) => (
                  <button
                    key={i}
                    onClick={() => book.update(page.id, { caption: c })}
                    className={`block w-full rounded-md border px-3 py-1.5 text-left font-serif text-[13px] transition ${
                      page.caption === c ? 'border-ok bg-ok/5' : 'border-line bg-surface hover:border-accent'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            {review && (
              <div className="mt-3 space-y-1.5">
                <p className="text-xs leading-relaxed text-ink">{review.summary}</p>
                {review.issues.map((it, i) => (
                  <IssueCard
                    key={i}
                    issue={it}
                    found={it.quote !== '' && page[it.field].includes(it.quote)}
                    done={!!done[`${page.id}:${i}`]}
                    onApply={() => applyIssue(page, `${page.id}:${i}`, it)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* ---------------------------------------------- 이 부 */}
      <section>
        <h3 className="pane-title mb-2">이 부 — {book.part.title}</h3>
        <button
          className={btn}
          disabled={!!busy || book.pages.length === 0}
          onClick={() =>
            run(
              'check',
              () =>
                aiCheckPart({
                  title: book.part.title,
                  pages: book.pages.map((p) => ({ folio: book.folios[p.id], question: p.question, answer: p.answer })),
                }),
              (d) => setChecks((m) => ({ ...m, [book.part.id]: d })),
            )
          }
        >
          {busy === 'check' ? `${book.pages.length}꼭지 읽는 중… (1~3분)` : '전체 점검 — 표기 · 문체 · 중복 · 흐름'}
        </button>

        {check && (
          <div className="mt-3 space-y-2">
            <p className="text-xs leading-relaxed whitespace-pre-wrap text-ink">{check.summary}</p>
            {check.terms.length > 0 && (
              <div className="rounded-lg bg-surface p-2.5">
                <p className="mb-1 text-[11px] font-medium text-muted">표기 흔들림</p>
                <ul className="space-y-0.5 text-xs">
                  {check.terms.map((t, i) => (
                    <li key={i}>
                      {t.variants.join(' / ')} → <b className="text-accent">{t.recommend}</b>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {check.issues.map((it, i) => {
              const p = folioToPage[it.folio]
              return (
                <div key={i}>
                  <button
                    className="mb-0.5 text-[11px] font-medium text-accent hover:underline disabled:text-faint"
                    disabled={!p}
                    onClick={() => p && book.select(p.id, true)}
                  >
                    {it.folio}쪽 →
                  </button>
                  <IssueCard
                    issue={it}
                    found={!!p && it.quote !== '' && p[it.field].includes(it.quote)}
                    done={!!done[`chk:${book.part.id}:${i}`]}
                    onApply={() => p && applyIssue(p, `chk:${book.part.id}:${i}`, it)}
                  />
                </div>
              )
            })}
            {check.issues.length === 0 && <p className="text-xs text-ok">꼭지끼리 어긋나는 곳을 찾지 못했습니다.</p>}
          </div>
        )}
      </section>
    </div>
  )
}

function IssueCard({
  issue,
  found,
  done,
  onApply,
}: {
  issue: Pick<Issue, 'kind' | 'quote' | 'suggestion' | 'reason' | 'field'>
  found: boolean
  done: boolean
  onApply: () => void
}) {
  const field = issue.field === 'question' ? '물음' : issue.field === 'answer' ? '답' : '그림 설명'
  return (
    <div className={`rounded-lg border bg-surface p-2.5 text-xs ${done ? 'border-ok/50 opacity-60' : 'border-line'}`}>
      <div className="mb-1 flex items-center gap-1.5">
        <span className={`rounded px-1.5 py-0.5 text-[10px] ${KIND_COLOR[issue.kind] ?? 'bg-sunk text-ink'}`}>{issue.kind}</span>
        <span className="text-[10px] text-faint">{field}</span>
      </div>
      {issue.quote && (
        <p className="font-serif leading-relaxed">
          <span className="text-warn line-through decoration-warn/50">{issue.quote}</span>
          {issue.suggestion && (
            <>
              {' → '}
              <span className="text-ok">{issue.suggestion}</span>
            </>
          )}
        </p>
      )}
      <p className="mt-1 leading-relaxed text-muted">{issue.reason}</p>
      {issue.suggestion && (
        <button
          onClick={onApply}
          disabled={!found || done}
          className="mt-1.5 rounded-md bg-accent px-2.5 py-0.5 text-[11px] text-white disabled:bg-sunk disabled:text-faint"
          title={found ? '' : '원문에서 이 대목을 찾지 못했습니다 (이미 고쳤을 수 있습니다)'}
        >
          {done ? '바꿈' : found ? '바꾸기' : '원문에 없음'}
        </button>
      )}
    </div>
  )
}
