'use server'

import {
  CAPTION_SCHEMA,
  CAPTION_SYSTEM,
  CHECK_SCHEMA,
  CHECK_SYSTEM,
  REVIEW_SCHEMA,
  REVIEW_SYSTEM,
  SHORTEN_SCHEMA,
  SHORTEN_SYSTEM,
  SPLIT_SCHEMA,
  SPLIT_SYSTEM,
  PDF_SCHEMA,
  PDF_SYSTEM,
  type CaptionOut,
  type PdfOut,
  type CheckOut,
  type ReviewOut,
  type ShortenOut,
  type SplitOut,
} from '@/lib/ai-prompts'
import type Anthropic from '@anthropic-ai/sdk'
import { assertAuth } from '@/lib/auth'
import { aiConfigured, askJson, DATA_NOTE, type AiResult } from '@/lib/claude'
import { one, sql } from '@/lib/db'

const sys = (s: string) => `${s}\n\n${DATA_NOTE}`

export async function aiStatus() {
  await assertAuth()
  return { configured: aiConfigured() }
}

/** 1. 원고 나누기 — 덩어리마다 물음/답/버림과 새 꼭지 여부 */
export async function aiSplit(blocks: { kind: 'text' | 'image'; text: string }[]): Promise<AiResult<SplitOut>> {
  await assertAuth()
  if (blocks.length === 0) return { error: '나눌 원고가 없습니다.' }
  // 역할을 가르는 데는 단락 앞부분이면 넉넉하다 — 긴 단락은 앞뒤만 보여 준다
  const lines = blocks.map((b, i) =>
    b.kind === 'image'
      ? `[${i}] 그림${b.text ? `: ${b.text}` : ''}`
      : `[${i}] ${b.text.length > 400 ? `${b.text.slice(0, 300)} … ${b.text.slice(-80)}` : b.text}`,
  )
  return askJson<SplitOut>({
    system: sys(SPLIT_SYSTEM),
    content: `덩어리 ${blocks.length}개입니다. 번호 0부터 ${blocks.length - 1}까지 모두 답하세요.\n\n<원고>\n${lines.join('\n')}\n</원고>`,
    schema: SPLIT_SCHEMA,
    maxTokens: 32000,
  })
}

/** 2. 넘침 줄이기 */
export async function aiShorten(input: { question: string; answer: string; targetChars: number }): Promise<AiResult<ShortenOut>> {
  await assertAuth()
  const now = input.question.replace(/\s/g, '').length + input.answer.replace(/\s/g, '').length
  return askJson<ShortenOut>({
    system: sys(SHORTEN_SYSTEM),
    content: `지금 물음+답이 공백 빼고 ${now}자입니다. 공백 빼고 ${input.targetChars}자 안으로 줄여 주세요.\n\n<물음>\n${input.question}\n</물음>\n\n<답>\n${input.answer}\n</답>`,
    schema: SHORTEN_SCHEMA,
  })
}

/** 3. 쪽 검토 */
export async function aiReview(input: { question: string; answer: string; caption: string }): Promise<AiResult<ReviewOut>> {
  await assertAuth()
  return askJson<ReviewOut>({
    system: sys(REVIEW_SYSTEM),
    content: `<물음>\n${input.question}\n</물음>\n\n<답>\n${input.answer}\n</답>${input.caption.trim() ? `\n\n<그림 설명>\n${input.caption}\n</그림 설명>` : ''}`,
    schema: REVIEW_SCHEMA,
  })
}

/** 4. 부 전체 점검 — 화면의 쪽 번호와 함께 받는다 (저장 전 글도 보도록) */
export async function aiCheckPart(input: {
  title: string
  pages: { folio: number; question: string; answer: string }[]
}): Promise<AiResult<CheckOut>> {
  await assertAuth()
  if (input.pages.length === 0) return { error: '점검할 꼭지가 없습니다.' }
  const body = input.pages.map((p) => `[${p.folio}쪽]\n<물음>\n${p.question}\n</물음>\n<답>\n${p.answer}\n</답>`).join('\n\n')
  return askJson<CheckOut>({
    system: sys(CHECK_SYSTEM),
    content: `«${input.title}» — ${input.pages.length}꼭지\n\n${body}`,
    schema: CHECK_SCHEMA,
    maxTokens: 64000,
  })
}

/** 5. 그림 설명 초안 */
export async function aiCaption(input: { imageId: string; question: string; answer: string }): Promise<AiResult<CaptionOut>> {
  await assertAuth()
  const f = await one(sql<{ mime: string; data: Buffer }>`select mime, data from files where id = ${input.imageId}`)
  if (!f) return { error: '그림을 찾지 못했습니다.' }
  const mime = f.mime as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
  return askJson<CaptionOut>({
    system: sys(CAPTION_SYSTEM),
    content: [
      { type: 'image', source: { type: 'base64', media_type: mime, data: f.data.toString('base64') } },
      { type: 'text', text: `<물음>\n${input.question}\n</물음>\n\n<답>\n${input.answer}\n</답>` },
    ],
    schema: CAPTION_SCHEMA,
    effort: 'low',
  })
}

/** 6. PDF 불러오기 — 브라우저가 보낸 쪽 그림 + 글자 층을 꼭지로 옮긴다. 한 번에 몇 쪽씩. */
export async function aiPdf(input: {
  pages: { no: number; text: string; image: string }[]
  prevTail: string
}): Promise<AiResult<PdfOut>> {
  await assertAuth()
  if (input.pages.length === 0) return { error: '읽을 쪽이 없습니다.' }
  if (input.pages.length > 12) return { error: '한 번에 12쪽까지만 보냅니다.' }
  const content: Anthropic.Beta.BetaContentBlockParam[] = []
  for (const p of input.pages) {
    content.push({ type: 'text', text: `[${p.no}쪽]` })
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.image } })
    content.push({
      type: 'text',
      text: p.text.trim() ? `<글자 층 ${p.no}쪽>\n${p.text.slice(0, 12000)}\n</글자 층>` : `<글자 층 ${p.no}쪽>(없음 — 그림을 읽으세요)</글자 층>`,
    })
  }
  content.push({
    type: 'text',
    text: `<앞 묶음 끝>\n${input.prevTail.trim() || '(없음 — 이 묶음이 처음입니다)'}\n</앞 묶음 끝>\n\n위 ${input.pages.length}쪽을 꼭지로 옮겨 주세요.`,
  })
  return askJson<PdfOut>({ system: sys(PDF_SYSTEM), content, schema: PDF_SCHEMA, maxTokens: 64000, effort: 'low' })
}
