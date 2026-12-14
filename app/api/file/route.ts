import { isAuthed } from '@/lib/auth'
import { one, sql } from '@/lib/db'
import { imageDims } from '@/lib/img-dims'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * 그림 올리기. 브라우저에서 미리 줄여 보내므로 받아 담기만 한다.
 * 따로 저장소를 두지 않고 데이터베이스에 담는다 — 설정할 것을 하나 덜려고.
 */
export const maxDuration = 60

const MAX_BYTES = 4 * 1024 * 1024
const OK_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

export async function POST(request: NextRequest) {
  if (!(await isAuthed())) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 })

  const form = await request.formData()
  const file = form.get('file')
  if (!(file instanceof File)) return NextResponse.json({ error: '그림이 없습니다.' }, { status: 400 })
  if (!OK_MIME.has(file.type)) return NextResponse.json({ error: '그림 파일(JPG·PNG·WebP·GIF)만 넣을 수 있습니다.' }, { status: 400 })
  if (file.size > MAX_BYTES) return NextResponse.json({ error: '그림이 너무 큽니다 (4MB 까지).' }, { status: 400 })

  const bytes = Buffer.from(await file.arrayBuffer())
  // 가로세로는 받은 파일 머리에서 직접 읽는다 — 브라우저가 보낸 값은 읽지 못할 때만
  const dims = imageDims(new Uint8Array(bytes))
  const width = dims?.width ?? (Number(form.get('width')) || null)
  const height = dims?.height ?? (Number(form.get('height')) || null)

  const row = await one(sql<{ id: string }>`
    insert into files (name, mime, data, width, height, size_bytes)
    values (${file.name || '그림'}, ${file.type}, ${bytes}, ${width}, ${height}, ${bytes.length})
    returning id
  `)
  if (!row) return NextResponse.json({ error: '담지 못했습니다.' }, { status: 500 })
  return NextResponse.json({ id: row.id, url: `/api/file/${row.id}`, width, height })
}
