import 'server-only'

import postgres from 'postgres'
import { imageDims } from './img-dims'
import { SCHEMA } from './schema'

/**
 * 데이터베이스 연결.
 *
 * Neon(베르셀 통합)이 넣어 주는 이름이 설정마다 달라 흔한 이름을 모두 본다.
 * 직접 넣을 때는 DATABASE_URL 하나면 된다. Neon 이든 집 컴퓨터의 Postgres 든 같은 길로 붙는다.
 */
function connectionString() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_POSTGRES_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    null
  )
}

export function isDbConfigured() {
  return Boolean(connectionString())
}

type Sql = ReturnType<typeof postgres>

const g = globalThis as unknown as { __msSql?: Sql; __msReady?: Promise<void> }

function client(): Sql {
  if (!g.__msSql) {
    const url = connectionString()
    if (!url) throw new Error('DATABASE_URL 이 설정되지 않았습니다 (.env.local 또는 배포 환경변수 확인)')
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url)
    g.__msSql = postgres(url, {
      // 서버리스 함수 하나가 연결을 여럿 쥐지 않게. Neon 풀러와도 맞춘다.
      max: 3,
      prepare: false,
      ssl: local ? false : 'require',
      idle_timeout: 20,
      onnotice: () => {},
    })
  }
  return g.__msSql
}

/** 표가 없으면 만든다. 프로세스마다 한 번. 다시 돌려도 안전하다. */
function ready() {
  if (!g.__msReady) {
    g.__msReady = client()
      .unsafe(SCHEMA)
      .then(() => fixImageDims())
      .then(() => orderOneThenAI())
      .then(() => orderSandelFirst())
      .then(() => undefined)
      .catch((e) => {
        g.__msReady = undefined
        throw e
      })
  }
  return g.__msReady
}

/**
 * 이미 올라간 그림의 가로세로를 그림 파일에서 다시 읽어 바로잡는다 — 한 번만.
 * (예전에 비어 있거나 실제와 다르게 적힌 값이 있어도 화면 · 내보내기가 원래 비율로 그리게)
 */
async function fixImageDims() {
  const db = client()
  const done = await db`select 1 from settings where key = 'fix_image_dims_v1'`
  if (done.length) return
  const ids = await db<{ id: string; width: number | null; height: number | null }[]>`select id, width, height from files`
  let fixed = 0
  for (const f of ids) {
    // 하나씩 읽는다 — 서버리스 함수의 메모리를 아끼려고
    const [row] = await db<{ head: Uint8Array }[]>`select substring(data from 1 for 65536) as head from files where id = ${f.id}`
    const d = row ? imageDims(new Uint8Array(row.head)) : null
    if (d && (d.width !== f.width || d.height !== f.height)) {
      await db`update files set width = ${d.width}, height = ${d.height} where id = ${f.id}`
      fixed++
    }
  }
  await db`insert into settings (key, value) values ('fix_image_dims_v1', ${JSON.stringify({ at: new Date().toISOString(), checked: ids.length, fixed })}::jsonb) on conflict (key) do nothing`
}

/**
 * 책 차례를 «1부 → 인공지능 8장면 → 2부 → 3부 → 4부» 로 — 한 번만.
 * 맨 앞이 첫머리(front)이고 바로 다음이 «1부…» 일 때만 둘의 자리를 맞바꾼다.
 * 그 밖의 순서(사람이 이미 바꿔 둔 것)는 건드리지 않는다.
 */
async function orderOneThenAI() {
  const db = client()
  const done = await db`select 1 from settings where key = 'order_1_ai_v1'`
  if (done.length) return
  const rows = await db<{ id: string; kind: string; title: string; position: number }[]>`
    select id, kind, title, position from parts order by position, created_at limit 2`
  const [a, b] = rows
  let swapped = false
  if (a && b && a.kind === 'front' && b.kind === 'part' && /^\s*1\s*부/.test(b.title)) {
    await db.begin(async (q) => {
      await q`update parts set position = ${b.position} where id = ${a.id}`
      await q`update parts set position = ${a.position} where id = ${b.id}`
    })
    swapped = true
  }
  await db`insert into settings (key, value) values ('order_1_ai_v1', ${JSON.stringify({ at: new Date().toISOString(), swapped })}::jsonb) on conflict (key) do nothing`
}

/**
 * 책 차례를 «1부 샌델 → 2부 하라리 → 인공지능 8장면 → 3부 맨큐 → 4부 다이슨» 으로 — 한 번만.
 * 다섯 부를 이름으로 하나씩 찾았을 때만 바꾼다. 부 이름 앞의 «N부» 도 새 번호로 고친다.
 */
async function orderSandelFirst() {
  const db = client()
  const done = await db`select 1 from settings where key = 'order_v2_sandel_first'`
  if (done.length) return
  const rows = await db<{ id: string; kind: string; title: string }[]>`select id, kind, title from parts`
  const find = (test: (r: { kind: string; title: string }) => boolean) => {
    const hit = rows.filter(test)
    return hit.length === 1 ? hit[0] : null
  }
  const want = [
    { row: find((r) => r.kind === 'part' && r.title.includes('샌델')), no: 1 },
    { row: find((r) => r.kind === 'part' && r.title.includes('하라리')), no: 2 },
    { row: find((r) => r.kind === 'front'), no: 0 },
    { row: find((r) => r.kind === 'part' && r.title.includes('맨큐')), no: 3 },
    { row: find((r) => r.kind === 'part' && r.title.includes('다이슨')), no: 4 },
  ]
  const ok = want.every((w) => w.row)
  if (ok) {
    await db.begin(async (q) => {
      for (const [i, w] of want.entries()) {
        const r = w.row!
        const title = w.no > 0 ? r.title.replace(/^\s*\d+\s*부/, `${w.no}부`) : r.title
        await q`update parts set position = ${(i + 1) * 1000}, title = ${title} where id = ${r.id}`
      }
    })
  }
  await db`insert into settings (key, value) values ('order_v2_sandel_first', ${JSON.stringify({ at: new Date().toISOString(), changed: ok })}::jsonb) on conflict (key) do nothing`
}

/**
 * 태그드 템플릿 SQL. 값은 모두 파라미터로 묶인다.
 *
 *   const rows = await sql<Page>`select * from pages where id = ${id}`
 */
export async function sql<T = Record<string, unknown>>(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Promise<T[]> {
  await ready()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = await client()(strings, ...(values as any[]))
  return rows as unknown as T[]
}

/** 여러 문장을 한 덩어리로. 중간에 실패하면 전부 되돌린다. */
export async function tx<T>(fn: (q: Sql) => Promise<T>): Promise<T> {
  await ready()
  return client().begin(async (q) => fn(q as unknown as Sql)) as Promise<T>
}

export async function one<T = Record<string, unknown>>(rows: Promise<T[]> | T[]): Promise<T | null> {
  const r = await rows
  return r[0] ?? null
}
