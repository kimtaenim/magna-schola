/**
 * 표 정의. 처음 붙을 때 그대로 돌린다 — 몇 번을 돌려도 같은 결과(idempotent).
 *
 * 책 한 권만 다루는 도구라 «책» 표는 없다. 부(parts) 아래 꼭지(pages)가 줄을 선다.
 * 꼭지 하나가 책 한 쪽이다: 물음 · 그림 · 답.
 */
export const SCHEMA = /* sql */ `

create table if not exists parts (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'part',          -- 'front' 첫머리 | 'part' 부
  title       text not null default '',
  subtitle    text not null default '',
  position    double precision not null default 0,
  target      int not null default 40,               -- 목표 꼭지 수
  created_at  timestamptz not null default now()
);

create table if not exists files (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default '',
  mime        text not null,
  data        bytea not null,
  width       int,
  height      int,
  size_bytes  int not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists pages (
  id            uuid primary key default gen_random_uuid(),
  part_id       uuid not null references parts(id) on delete cascade,
  position      double precision not null default 0,
  question      text not null default '',
  answer        text not null default '',
  image_id      uuid references files(id) on delete set null,
  caption       text not null default '',
  image_scale   int not null default 100,             -- 그림 자리 안에서 몇 % 로 놓을지
  status        text not null default 'draft',        -- draft | review | done
  note          text not null default '',             -- 편집 메모. 책에는 안 나간다
  updated_at    timestamptz not null default now(),
  created_at    timestamptz not null default now()
);
create index if not exists pages_part_idx on pages(part_id, position);

create table if not exists page_revisions (
  id          bigserial primary key,
  page_id     uuid not null references pages(id) on delete cascade,
  question    text not null,
  answer      text not null,
  image_id    uuid,
  caption     text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists page_revisions_idx on page_revisions(page_id, created_at desc);

create table if not exists settings (
  key    text primary key,
  value  jsonb not null
);

-- 처음 열 때 책의 뼈대를 세운다. 부가 하나라도 있으면 건드리지 않는다.
insert into parts (kind, title, subtitle, position, target)
select * from (values
  ('front', '유발 하라리가 보는 인공지능 8장면', '', 1000::double precision, 8),
  ('part',  '1부 하라리', '', 2000, 40),
  ('part',  '2부 샌델',   '', 3000, 40),
  ('part',  '3부 맨큐',   '', 4000, 40),
  ('part',  '4부 다이슨', '', 5000, 40)
) as v(kind, title, subtitle, position, target)
where not exists (select 1 from parts);
`
