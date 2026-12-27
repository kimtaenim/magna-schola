'use server'

import { assertAuth } from '@/lib/auth'
import { between, normalizeLayout, type Layout } from '@/lib/book'
import { one, sql, tx } from '@/lib/db'
import type { Page, PageStatus, PartKind } from '@/lib/types'

/* ------------------------------------------------------------------ 부 */

export async function createPart(input: { title: string; kind?: PartKind }) {
  await assertAuth()
  const last = await one(sql<{ m: number | null }>`select max(position) as m from parts`)
  const row = await one(sql<{ id: string }>`
    insert into parts (kind, title, position)
    values (${input.kind ?? 'part'}, ${input.title.trim() || '새 부'}, ${(last?.m ?? 0) + 1000})
    returning id
  `)
  return { id: row!.id }
}

export async function updatePart(
  id: string,
  patch: { title?: string; subtitle?: string; kind?: PartKind },
) {
  await assertAuth()
  const cur = await one(sql<{ title: string; subtitle: string; kind: PartKind }>`
    select title, subtitle, kind from parts where id = ${id}
  `)
  if (!cur) return
  await sql`
    update parts set
      title = ${patch.title?.trim() || cur.title},
      subtitle = ${patch.subtitle ?? cur.subtitle},
      kind = ${patch.kind ?? cur.kind}
    where id = ${id}
  `
}

export async function deletePart(id: string) {
  await assertAuth()
  await sql`delete from parts where id = ${id}`
}

export async function shiftPart(id: string, dir: 'up' | 'down') {
  await assertAuth()
  const rows = await sql<{ id: string; position: number }>`select id, position from parts order by position, created_at`
  const i = rows.findIndex((r) => r.id === id)
  const j = dir === 'up' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= rows.length) return
  await tx(async (q) => {
    await q`update parts set position = ${rows[j].position} where id = ${rows[i].id}`
    await q`update parts set position = ${rows[i].position} where id = ${rows[j].id}`
  })
}

/* ---------------------------------------------------------------- 꼭지 */

async function positionAfter(partId: string, afterId: string | null) {
  const rows = await sql<{ id: string; position: number }>`
    select id, position from pages where part_id = ${partId} order by position, created_at
  `
  if (afterId === null) return between(rows.at(-1)?.position ?? null, null)
  if (afterId === 'start') return between(null, rows[0]?.position ?? null)
  const i = rows.findIndex((r) => r.id === afterId)
  if (i < 0) return between(rows.at(-1)?.position ?? null, null)
  return between(rows[i].position, rows[i + 1]?.position ?? null)
}

/** 새 꼭지. afterId 뒤에(없으면 맨 끝, 'start' 면 맨 앞). */
export async function createPage(partId: string, afterId: string | null = null): Promise<Page> {
  await assertAuth()
  const position = await positionAfter(partId, afterId)
  const row = await one(sql<Page>`
    insert into pages (part_id, position) values (${partId}, ${position}) returning *
  `)
  return { ...row!, image_w: null, image_h: null }
}

export interface PagePatch {
  question?: string
  answer?: string
  caption?: string
  image_id?: string | null
  image_scale?: number
  status?: PageStatus
  note?: string
}

/**
 * 꼭지 저장. 쓰는 대로 자주 불린다.
 * 바뀌기 전 글을 이력으로 남기되, 같은 꼭지는 10분에 한 판만 — 글자마다 판이 쌓이지 않게.
 */
export async function savePage(id: string, patch: PagePatch) {
  await assertAuth()
  return tx(async (q) => {
    const [cur] = await q<Page[]>`select * from pages where id = ${id} for update`
    if (!cur) return { error: '꼭지가 없습니다.' as const }

    const next = {
      question: patch.question ?? cur.question,
      answer: patch.answer ?? cur.answer,
      caption: patch.caption ?? cur.caption,
      image_id: patch.image_id === undefined ? cur.image_id : patch.image_id,
      image_scale:
        patch.image_scale === undefined ? cur.image_scale : Math.min(100, Math.max(20, Math.round(patch.image_scale))),
      status: patch.status ?? cur.status,
      note: patch.note ?? cur.note,
    }

    const textChanged =
      next.question !== cur.question ||
      next.answer !== cur.answer ||
      next.image_id !== cur.image_id ||
      next.caption !== cur.caption
    if (textChanged && (cur.question || cur.answer || cur.image_id)) {
      const [last] = await q<{ created_at: Date }[]>`
        select created_at from page_revisions where page_id = ${id} order by created_at desc limit 1
      `
      if (!last || Date.now() - new Date(last.created_at).getTime() > 10 * 60 * 1000) {
        await q`
          insert into page_revisions (page_id, question, answer, image_id, caption)
          values (${id}, ${cur.question}, ${cur.answer}, ${cur.image_id}, ${cur.caption})
        `
      }
    }

    const [row] = await q<{ updated_at: Date }[]>`
      update pages set
        question = ${next.question}, answer = ${next.answer}, caption = ${next.caption},
        image_id = ${next.image_id}, image_scale = ${next.image_scale},
        status = ${next.status}, note = ${next.note}, updated_at = now()
      where id = ${id}
      returning updated_at
    `
    return { updated_at: new Date(row.updated_at).toISOString() }
  })
}

export async function deletePage(id: string) {
  await assertAuth()
  await sql`delete from pages where id = ${id}`
}

/** 지운 꼭지를 되살린다 (되돌리기). 같은 id · 같은 자리로. 그림이 지워졌으면 그림 없이 */
export async function restorePage(p: Page) {
  await assertAuth()
  await sql`
    insert into pages (id, part_id, position, question, answer, image_id, caption, image_scale, status, note)
    values (${p.id}, ${p.part_id}, ${p.position}, ${p.question}, ${p.answer},
            (select id from files where id = ${p.image_id}), ${p.caption}, ${p.image_scale}, ${p.status}, ${p.note ?? ''})
    on conflict (id) do nothing
  `
}

/** 꼭지를 옮긴다. 다른 부로도. before/after 는 놓일 자리의 앞뒤 꼭지. */
export async function movePage(id: string, partId: string, beforeId: string | null, afterId: string | null) {
  await assertAuth()
  const pos = async (pid: string | null) =>
    pid ? ((await one(sql<{ position: number }>`select position from pages where id = ${pid}`))?.position ?? null) : null
  let position = between(await pos(beforeId), await pos(afterId))
  if (!beforeId && !afterId) position = await positionAfter(partId, null)
  await sql`update pages set part_id = ${partId}, position = ${position}, updated_at = now() where id = ${id}`
}

export async function shiftPage(id: string, dir: 'up' | 'down') {
  await assertAuth()
  const me = await one(sql<{ part_id: string }>`select part_id from pages where id = ${id}`)
  if (!me) return
  const rows = await sql<{ id: string; position: number }>`
    select id, position from pages where part_id = ${me.part_id} order by position, created_at
  `
  const i = rows.findIndex((r) => r.id === id)
  const j = dir === 'up' ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= rows.length) return
  await tx(async (q) => {
    await q`update pages set position = ${rows[j].position} where id = ${rows[i].id}`
    await q`update pages set position = ${rows[i].position} where id = ${rows[j].id}`
  })
}

/* ------------------------------------------------------------ 불러오기 */

export interface ImportPage {
  question: string
  answer: string
  image_id: string | null
  caption: string
}

/** 꼭지 여러 개를 한 번에. replace 면 그 부의 꼭지를 먼저 비운다. */
export async function importPages(partId: string, pages: ImportPage[], mode: 'append' | 'replace' | number) {
  await assertAuth()
  return tx(async (q) => {
    if (mode === 'replace') await q`delete from pages where part_id = ${partId}`
    const rows = await q<{ id: string; position: number }[]>`
      select id, position from pages where part_id = ${partId} order by position, created_at
    `
    // 숫자면 그 순번(0부터) 앞에 끼워 넣는다
    let lo: number | null
    let hi: number | null
    if (typeof mode === 'number' && mode < rows.length) {
      lo = rows[mode - 1]?.position ?? null
      hi = rows[mode].position
    } else {
      lo = rows.at(-1)?.position ?? null
      hi = null
    }
    const start = lo ?? (hi !== null ? hi - 1000 : 0)
    const step = hi !== null ? (hi - start) / (pages.length + 1) : 1000
    let n = 0
    const made: Page[] = []
    for (const p of pages) {
      n++
      const [row] = await q<Page[]>`
        insert into pages (part_id, position, question, answer, image_id, caption)
        values (${partId}, ${start + step * n}, ${p.question}, ${p.answer}, ${p.image_id}, ${p.caption})
        returning *
      `
      made.push({ ...row, updated_at: new Date(row.updated_at).toISOString() })
    }
    // 화면이 새로 고침을 기다리지 않고 바로 그릴 수 있게 넣은 꼭지를 돌려준다
    return { count: pages.length, pages: made }
  })
}

/** 그림만 여러 장: 그림이 빈 꼭지에 차례로 넣고, 남으면 새 꼭지를 만든다. */
export async function fillImages(partId: string, imageIds: string[], mode: 'fill' | 'new') {
  await assertAuth()
  return tx(async (q) => {
    const rows = await q<{ id: string; position: number; image_id: string | null }[]>`
      select id, position, image_id from pages where part_id = ${partId} order by position, created_at
    `
    const empty = mode === 'fill' ? rows.filter((r) => !r.image_id) : []
    let filled = 0
    let created = 0
    let last = rows.at(-1)?.position ?? 0
    for (const img of imageIds) {
      const slot = empty.shift()
      if (slot) {
        await q`update pages set image_id = ${img}, updated_at = now() where id = ${slot.id}`
        filled++
      } else {
        last += 1000
        await q`insert into pages (part_id, position, image_id) values (${partId}, ${last}, ${img})`
        created++
      }
    }
    return { filled, created }
  })
}

/* ---------------------------------------------------------------- 이력 */

export interface Revision {
  id: string
  question: string
  answer: string
  image_id: string | null
  caption: string
  created_at: string
}

export async function listRevisions(pageId: string): Promise<Revision[]> {
  await assertAuth()
  const rows = await sql<Revision & { created_at: Date; id: string | number }>`
    select id, question, answer, image_id, caption, created_at
      from page_revisions where page_id = ${pageId} order by created_at desc limit 50
  `
  return rows.map((r) => ({ ...r, id: String(r.id), created_at: new Date(r.created_at).toISOString() }))
}

/* ---------------------------------------------------------------- 판형 */

export async function saveLayout(layout: Partial<Layout>) {
  await assertAuth()
  const value = normalizeLayout(layout)
  await sql`
    insert into settings (key, value) values ('layout', ${JSON.stringify(value)}::jsonb)
    on conflict (key) do update set value = excluded.value
  `
  return value
}
