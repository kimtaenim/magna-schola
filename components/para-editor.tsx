'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * 단락 편집기 — 단락 하나가 고칠 수 있는 칸 하나.
 *
 * 책 쪽 위에서 바로 고치려면 들여쓰기·양끝 맞춤·단락 사이가 인쇄본과 같아야 하는데,
 * 글상자(textarea) 하나로는 단락마다 모양을 줄 수 없다. 그래서 단락마다 contentEditable 칸을 둔다.
 *   Enter       — 그 자리에서 단락을 가른다 (한글 조합 중이어도 조합이 끝난 뒤에 가른다)
 *   Backspace   — 단락 맨 앞에서 누르면 앞 단락과 합친다
 *   Delete      — 단락 맨 끝에서 누르면 뒤 단락과 합친다
 *   ↑ ↓         — 단락 맨 앞·맨 끝에서 앞뒤 단락으로
 *   붙여넣기    — 여러 줄이면 줄마다 단락이 된다. 서식은 버린다
 * 바깥으로는 한 줄에 한 단락인 글(string)만 주고받는다.
 */

interface P {
  id: number
  text: string
}

let seq = 1
const split = (v: string): P[] => (v === '' ? [''] : v.split('\n')).map((text) => ({ id: seq++, text }))

export function ParaEditor({
  value,
  onChange,
  placeholder,
  className = 'bp-p',
  onFocus,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  onFocus?: () => void
}) {
  const [paras, setParas] = useState<P[]>(() => split(value))
  const [emitted, setEmitted] = useState(value)
  // 바깥에서 바뀌었다(이력 되돌리기·다른 창에서 고침) — 새로 편다
  if (value !== emitted) {
    setEmitted(value)
    setParas(split(value))
  }
  const refs = useRef(new Map<number, HTMLDivElement>())
  const focusReq = useRef<{ id: number; offset: number } | null>(null)

  useLayoutEffect(() => {
    const req = focusReq.current
    if (!req) return
    focusReq.current = null
    const el = refs.current.get(req.id)
    if (el) {
      el.focus()
      setCaret(el, req.offset)
    }
  })

  const commit = (next: P[], focus?: { id: number; offset: number }) => {
    if (focus) focusReq.current = focus
    setParas(next)
    const v = next.map((p) => p.text).join('\n')
    setEmitted(v)
    onChange(v)
  }

  const textOf = (i: number) => refs.current.get(paras[i].id)?.textContent ?? paras[i].text

  const splitAt = (i: number, insert: string[] = ['']) => {
    const el = refs.current.get(paras[i].id)
    if (!el) return
    const text = el.textContent ?? ''
    const { start, end } = getSel(el)
    const before = text.slice(0, start)
    const after = text.slice(end)
    // 붙여넣은 여러 줄: 첫 줄은 커서 앞에 이어 붙이고, 마지막 줄 뒤에 커서 뒤 글이 온다
    const lines = insert
    const head = before + lines[0]
    const tail = lines.length > 1 ? lines.slice(1) : []
    const made: P[] = []
    if (tail.length === 0) {
      // Enter
      made.push({ id: seq++, text: after })
      commit([...paras.slice(0, i), { ...paras[i], text: head }, ...made, ...paras.slice(i + 1)], {
        id: made[0].id,
        offset: 0,
      })
      return
    }
    tail.forEach((t, k) => made.push({ id: seq++, text: k === tail.length - 1 ? t + after : t }))
    const last = made[made.length - 1]
    commit([...paras.slice(0, i), { ...paras[i], text: head }, ...made, ...paras.slice(i + 1)], {
      id: last.id,
      offset: last.text.length - after.length,
    })
  }

  const mergeWithPrev = (i: number) => {
    if (i === 0) return
    const prevText = textOf(i - 1)
    const merged = { ...paras[i - 1], text: prevText + textOf(i) }
    commit([...paras.slice(0, i - 1), merged, ...paras.slice(i + 1)], { id: merged.id, offset: prevText.length })
  }

  const onKeyDown = (i: number) => (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    const el = e.currentTarget
    const len = (el.textContent ?? '').length
    const { start, end } = getSel(el)
    if (e.key === 'Backspace' && start === 0 && end === 0 && i > 0) {
      e.preventDefault()
      mergeWithPrev(i)
    } else if (e.key === 'Delete' && start === len && end === len && i < paras.length - 1) {
      e.preventDefault()
      mergeWithPrev(i + 1)
    } else if (e.key === 'ArrowUp' && start === 0 && end === 0 && i > 0) {
      e.preventDefault()
      focusReq.current = { id: paras[i - 1].id, offset: textOf(i - 1).length }
      setParas([...paras])
    } else if (e.key === 'ArrowDown' && start === len && end === len && i < paras.length - 1) {
      e.preventDefault()
      focusReq.current = { id: paras[i + 1].id, offset: 0 }
      setParas([...paras])
    }
  }

  // React 의 onBeforeInput 은 inputType 을 모른다 — 진짜 beforeinput 을 Para 가 받아 넘긴다
  const onBeforeInput = (i: number) => (e: InputEvent) => {
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
      e.preventDefault()
      splitAt(i)
    }
  }

  const onPaste = (i: number) => (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    const lines = text.split('\n').filter((l) => l.trim() !== '')
    if (lines.length === 0) return
    if (lines.length === 1) {
      document.execCommand('insertText', false, lines[0])
      return
    }
    splitAt(i, lines)
  }

  const onInput = (i: number) => (e: React.FormEvent<HTMLDivElement>) => {
    const text = (e.currentTarget.textContent ?? '').replace(/\n/g, '')
    const next = paras.map((p, k) => (k === i ? { ...p, text } : p))
    setParas(next)
    const v = next.map((p) => p.text).join('\n')
    setEmitted(v)
    onChange(v)
  }

  return (
    <>
      {paras.map((p, i) => (
        <Para
          key={p.id}
          text={p.text}
          className={className}
          placeholder={paras.length === 1 ? placeholder : undefined}
          register={(el) => {
            if (el) refs.current.set(p.id, el)
            else refs.current.delete(p.id)
          }}
          onInput={onInput(i)}
          onKeyDown={onKeyDown(i)}
          onBeforeInput={onBeforeInput(i)}
          onPaste={onPaste(i)}
          onFocus={onFocus}
        />
      ))}
    </>
  )
}

function Para({
  text,
  register,
  className,
  placeholder,
  onBeforeInput,
  ...handlers
}: {
  text: string
  register: (el: HTMLDivElement | null) => void
  className: string
  placeholder?: string
  onInput: React.FormEventHandler<HTMLDivElement>
  onKeyDown: React.KeyboardEventHandler<HTMLDivElement>
  onBeforeInput: (e: InputEvent) => void
  onPaste: React.ClipboardEventHandler<HTMLDivElement>
  onFocus?: () => void
}) {
  const el = useRef<HTMLDivElement | null>(null)
  // 글은 React 가 아니라 여기서 직접 넣는다 — 쓰는 도중 커서가 튀지 않게
  useLayoutEffect(() => {
    if (el.current && el.current.textContent !== text) el.current.textContent = text
  }, [text])
  // 늘 마지막 처리기를 부른다 (단락 순번이 바뀌어도)
  const before = useRef(onBeforeInput)
  useLayoutEffect(() => {
    before.current = onBeforeInput
  })
  useEffect(() => {
    const node = el.current
    if (!node) return
    const h = (e: Event) => before.current(e as InputEvent)
    node.addEventListener('beforeinput', h)
    return () => node.removeEventListener('beforeinput', h)
  }, [])
  return (
    <div
      ref={(n) => {
        el.current = n
        register(n)
      }}
      className={className}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      data-ph={placeholder}
      {...handlers}
    />
  )
}

/** 칸 안에서 선택한 자리(글자 수) */
function getSel(el: HTMLElement) {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return { start: 0, end: 0 }
  const r = sel.getRangeAt(0)
  if (!el.contains(r.startContainer)) return { start: 0, end: 0 }
  const pre = document.createRange()
  pre.selectNodeContents(el)
  pre.setEnd(r.startContainer, r.startOffset)
  const start = pre.toString().length
  pre.setEnd(r.endContainer, r.endOffset)
  return { start, end: pre.toString().length }
}

function setCaret(el: HTMLElement, offset: number) {
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  const node = el.firstChild
  if (node && node.nodeType === Node.TEXT_NODE) {
    range.setStart(node, Math.min(offset, node.textContent?.length ?? 0))
  } else {
    range.setStart(el, 0)
  }
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
}
