/**
 * 복사. 글은 글로, 그림은 그림(PNG)으로 클립보드에 넣는다 —
 * 워드·한글·인디자인·카톡 어디에 붙여도 그림으로 들어가게.
 */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

/** 클립보드는 PNG 만 확실히 받는다. 어떤 그림이든 PNG 로 다시 그린다. */
async function toPng(url: string): Promise<Blob> {
  const res = await fetch(url)
  const blob = await res.blob()
  if (blob.type === 'image/png') return blob
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('png'))), 'image/png'))
}

export async function copyImage(url: string) {
  try {
    // 사파리는 write 를 사용자 동작 안에서 «바로» 불러야 한다 — Blob 대신 약속을 넘긴다
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(url) })])
    return true
  } catch {
    return false
  }
}

/** 글과 그림을 함께 (워드 등 서식 붙여넣기). 안 되면 글만. */
export async function copyRich(html: string, text: string) {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      }),
    ])
    return true
  } catch {
    return copyText(text)
  }
}

/** 파일로 내려받기 */
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
