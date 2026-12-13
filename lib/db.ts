import 'server-only'

import postgres from 'postgres'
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
      .then(() => undefined)
      .catch((e) => {
        g.__msReady = undefined
        throw e
      })
  }
  return g.__msReady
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
