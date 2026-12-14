/**
 * 그림 올리기 (브라우저).
 *
 * 인쇄에 쓸 그림이라 넉넉히 둔다: 판면 가로가 10cm 안팎이니 300dpi 로도 1200px 이면 된다.
 * 가로 2000px 을 넘으면 줄이고, 큰 사진은 JPEG 로 바꾼다. 작은 PNG(선화 등)는 그대로.
 */
import { exifOrientation } from './img-dims'

export const MAX_WIDTH = 2000
const KEEP_BYTES = 2_500_000

export interface Uploaded {
  id: string
  url: string
  width: number | null
  height: number | null
}

async function prepare(file: Blob, name: string): Promise<{ blob: Blob; width: number; height: number; name: string }> {
  if (typeof createImageBitmap !== 'function') return { blob: file, width: 0, height: 0, name }
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_WIDTH / bitmap.width)
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)
    const okType = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    // 폰 사진처럼 방향 표시(EXIF)가 있으면 다시 그려 방향을 그림에 박는다 — 워드 등에서 눕지 않게
    const rotated = file.type === 'image/jpeg' && exifOrientation(new Uint8Array(await file.slice(0, 65536).arrayBuffer())) !== 1
    if (scale === 1 && okType && file.size < KEEP_BYTES && !rotated) {
      bitmap.close()
      return { blob: file, width: w, height: h, name }
    }
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9))
    if (!blob) return { blob: file, width: w, height: h, name }
    return { blob, width: w, height: h, name: name.replace(/\.[a-z0-9]+$/i, '') + '.jpg' }
  } catch {
    return { blob: file, width: 0, height: 0, name }
  }
}

export async function uploadImage(file: Blob, name = '그림'): Promise<Uploaded | { error: string }> {
  const p = await prepare(file, (file as File).name || name)
  const form = new FormData()
  form.append('file', new File([p.blob], p.name, { type: p.blob.type || 'image/jpeg' }))
  if (p.width) form.append('width', String(p.width))
  if (p.height) form.append('height', String(p.height))
  try {
    const res = await fetch('/api/file', { method: 'POST', body: form })
    const data = (await res.json()) as Partial<Uploaded> & { error?: string }
    if (!res.ok || !data.id) return { error: data.error ?? '그림을 올리지 못했습니다.' }
    return { id: data.id, url: data.url!, width: data.width ?? null, height: data.height ?? null }
  } catch {
    return { error: '그림을 올리지 못했습니다.' }
  }
}

/** data: 주소나 일반 주소를 Blob 으로 */
export async function srcToBlob(src: string): Promise<Blob> {
  const res = await fetch(src)
  return res.blob()
}
