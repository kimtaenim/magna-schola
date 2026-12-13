import { isAuthed } from '@/lib/auth'
import { one, sql } from '@/lib/db'
import { NextResponse } from 'next/server'

/** 그림 내려주기. 한 번 올린 그림은 바뀌지 않으므로 오래 캐시하되 private 로. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthed())) return new NextResponse('로그인이 필요합니다.', { status: 401 })
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse('없음', { status: 404 })

  const row = await one(sql<{ mime: string; data: Buffer; name: string }>`
    select mime, data, name from files where id = ${id}
  `)
  if (!row) return new NextResponse('없음', { status: 404 })

  return new NextResponse(new Uint8Array(row.data), {
    headers: {
      'content-type': row.mime,
      'content-length': String(row.data.length),
      'cache-control': 'private, max-age=31536000, immutable',
    },
  })
}
