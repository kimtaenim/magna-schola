import 'server-only'

import { normalizeLayout, type Layout } from './book'
import { one, sql } from './db'
import type { Page, PageLine, PartRow } from './types'

export async function loadParts() {
  return sql<PartRow>`
    select p.*, (select count(*)::int from pages x where x.part_id = p.id) as page_count
      from parts p
     order by p.position, p.created_at
  `
}

/** 목차에 보일 꼭지 줄. 물음 첫 줄만. */
export async function loadLines() {
  return sql<PageLine>`
    select id, part_id, position, left(split_part(question, E'\n', 1), 80) as question,
           image_id is not null as has_image, status
      from pages
     order by position, created_at
  `
}

export async function loadPages(partId?: string) {
  if (partId) {
    return sql<Page>`
      select p.*, f.width as image_w, f.height as image_h
        from pages p left join files f on f.id = p.image_id
       where p.part_id = ${partId}
       order by p.position, p.created_at
    `
  }
  return sql<Page>`
    select p.*, f.width as image_w, f.height as image_h
      from pages p
      join parts r on r.id = p.part_id
      left join files f on f.id = p.image_id
     order by r.position, r.created_at, p.position, p.created_at
  `
}

export async function loadLayout(): Promise<Layout> {
  const row = await one(sql<{ value: unknown }>`select value from settings where key = 'layout'`)
  return normalizeLayout(row?.value)
}
