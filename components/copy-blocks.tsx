'use client'

import { paragraphs } from '@/lib/book'
import { copyImage, copyRich, copyText, download } from '@/lib/clipboard'
import { fileUrl, type Page } from '@/lib/types'
import { useState } from 'react'

/** 눌렀다는 표시를 잠깐 */
function useFlash() {
  const [on, setOn] = useState<string | null>(null)
  const flash = (k: string) => {
    setOn(k)
    setTimeout(() => setOn((c) => (c === k ? null : c)), 1300)
  }
  return [on, flash] as const
}

/** 단락 하나 — 누르면 복사 */
export function CopyPara({ text, tone = 'a' }: { text: string; tone?: 'q' | 'a' }) {
  const [on, flash] = useFlash()
  return (
    <button
      onClick={async () => {
        await copyText(text)
        flash('x')
      }}
      title="눌러서 이 단락 복사"
      className={`group/cp relative block w-full rounded-md border px-3 py-2 pr-12 text-left font-serif text-[13.5px] leading-relaxed transition ${
        on ? 'border-ok bg-ok/5' : 'border-line bg-surface hover:border-accent/50'
      } ${tone === 'q' ? 'font-semibold text-accent-deep' : 'text-ink'}`}
      style={{ wordBreak: 'keep-all' }}
    >
      {text}
      <span
        className={`absolute top-2 right-2 rounded px-1.5 py-0.5 font-sans text-[10px] font-normal ${
          on ? 'bg-ok text-white' : 'text-faint group-hover/cp:bg-accent-soft group-hover/cp:text-accent'
        }`}
      >
        {on ? '복사됨' : '복사'}
      </span>
    </button>
  )
}

/** 그림 파일 고르기 단추 — 그림 바꾸기 · 넣기 */
function PickImage({ label, onFile, className }: { label: string; onFile: (f: File) => void; className: string }) {
  return (
    <label className={`${className} cursor-pointer`}>
      {label}
      <input
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) onFile(f)
        }}
      />
    </label>
  )
}

/** 그림 하나 — 그림째 복사 · 내려받기 (편집 화면에선 바꾸기도) */
export function CopyImage({
  imageId,
  caption,
  filename,
  onImageFile,
}: {
  imageId: string
  caption: string
  filename: string
  onImageFile?: (f: File) => void
}) {
  const [on, flash] = useFlash()
  const url = fileUrl(imageId)
  const btn = 'rounded-md border border-line bg-surface px-2.5 py-1 text-xs text-muted transition hover:border-accent hover:text-accent'
  return (
    <div className="rounded-md border border-line bg-surface p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={caption} className="mx-auto max-h-56 w-auto rounded" />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          className={`${btn} ${on === 'img' ? '!border-ok !text-ok' : ''}`}
          onClick={async () => {
            const ok = await copyImage(url)
            if (ok) flash('img')
            else alert('이 브라우저는 그림 복사를 막고 있습니다. «내려받기» 를 쓰세요.')
          }}
        >
          {on === 'img' ? '그림 복사됨' : '그림 복사'}
        </button>
        <button
          className={btn}
          onClick={async () => {
            const blob = await (await fetch(url)).blob()
            const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg'
            download(blob, `${filename}.${ext}`)
          }}
        >
          내려받기
        </button>
        {caption.trim() && (
          <button
            className={`${btn} ${on === 'cap' ? '!border-ok !text-ok' : ''}`}
            onClick={async () => {
              await copyText(caption.trim())
              flash('cap')
            }}
          >
            {on === 'cap' ? '설명 복사됨' : '설명 복사'}
          </button>
        )}
        {onImageFile && <PickImage label="그림 바꾸기" onFile={onImageFile} className={btn} />}
      </div>
    </div>
  )
}

async function toDataUrl(url: string) {
  const blob = await (await fetch(url)).blob()
  return new Promise<string>((done) => {
    const r = new FileReader()
    r.onload = () => done(String(r.result))
    r.readAsDataURL(blob)
  })
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** 꼭지 하나 통째로 — 글은 글로, 그림은 그림으로 (워드·한글에 서식째 붙는다) */
export async function copyWholePage(p: Pick<Page, 'question' | 'answer' | 'image_id' | 'caption'>) {
  const q = paragraphs(p.question)
  const a = paragraphs(p.answer)
  const text = [...q, '', ...a].join('\n').trim()
  let img = ''
  if (p.image_id) {
    try {
      img = `<p><img src="${await toDataUrl(fileUrl(p.image_id))}" style="max-width:100%"></p>`
      if (p.caption.trim()) img += `<p style="text-align:center;font-size:9pt">${esc(p.caption.trim())}</p>`
    } catch {}
  }
  const html =
    q.map((t) => `<p><b>${esc(t)}</b></p>`).join('') + img + a.map((t) => `<p>${esc(t)}</p>`).join('')
  return copyRich(html, text)
}

/** 꼭지 하나를 단락·그림마다 복사할 수 있게 펼친다 */
export function PageCopyBlocks({
  page,
  folio,
  onImageFile,
}: {
  page: Pick<Page, 'question' | 'answer' | 'image_id' | 'caption'>
  folio: number
  /** 편집 화면 — 이 꼭지의 그림을 바꾸거나 넣는다 */
  onImageFile?: (f: File) => void
}) {
  const q = paragraphs(page.question)
  const a = paragraphs(page.answer)
  const [on, flash] = useFlash()
  const small = 'rounded px-2 py-0.5 text-[11px] text-muted transition hover:bg-surface hover:text-accent'
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <button
          className={`${small} ${on === 'all' ? '!text-ok' : ''}`}
          onClick={async () => {
            await copyWholePage(page)
            flash('all')
          }}
          title="글과 그림을 함께 — 워드·한글에 붙이면 그림도 들어갑니다"
        >
          {on === 'all' ? '✓ 복사됨' : '⧉ 꼭지 통째로'}
        </button>
        <button
          className={`${small} ${on === 'text' ? '!text-ok' : ''}`}
          onClick={async () => {
            await copyText([...q, '', ...a].join('\n').trim())
            flash('text')
          }}
        >
          {on === 'text' ? '✓ 복사됨' : '⧉ 글만'}
        </button>
        {q.length > 1 && (
          <button
            className={`${small} ${on === 'q' ? '!text-ok' : ''}`}
            onClick={async () => {
              await copyText(q.join('\n'))
              flash('q')
            }}
          >
            {on === 'q' ? '✓' : '⧉'} 물음 전체
          </button>
        )}
        {a.length > 1 && (
          <button
            className={`${small} ${on === 'a' ? '!text-ok' : ''}`}
            onClick={async () => {
              await copyText(a.join('\n'))
              flash('a')
            }}
          >
            {on === 'a' ? '✓' : '⧉'} 답 전체
          </button>
        )}
      </div>
      {q.length === 0 && a.length === 0 && !page.image_id && <p className="text-xs text-faint">빈 꼭지입니다.</p>}
      {q.map((t, i) => (
        <CopyPara key={`q${i}`} text={t} tone="q" />
      ))}
      {page.image_id ? (
        <CopyImage
          imageId={page.image_id}
          caption={page.caption}
          filename={`${String(folio).padStart(3, '0')}쪽-그림`}
          onImageFile={onImageFile}
        />
      ) : (
        onImageFile && (
          <PickImage
            label="+ 그림 넣기"
            onFile={onImageFile}
            className="block rounded-md border border-dashed border-line-strong bg-surface px-2.5 py-3 text-center text-xs text-muted transition hover:border-accent hover:text-accent"
          />
        )
      )}
      {a.map((t, i) => (
        <CopyPara key={`a${i}`} text={t} />
      ))}
    </div>
  )
}
