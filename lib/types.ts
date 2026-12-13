export type PartKind = 'front' | 'part'
export type PageStatus = 'draft' | 'review' | 'done'

export interface Part {
  id: string
  kind: PartKind
  title: string
  subtitle: string
  position: number
  target: number
}

export interface PartRow extends Part {
  page_count: number
}

export interface Page {
  id: string
  part_id: string
  position: number
  question: string
  answer: string
  image_id: string | null
  caption: string
  image_scale: number
  status: PageStatus
  note: string
  updated_at: string
  /** 그림의 원래 크기. 내보내기에서 비율을 맞출 때 쓴다 */
  image_w?: number | null
  image_h?: number | null
}

/** 목차에 한 줄로 보이는 꼭지 */
export interface PageLine {
  id: string
  part_id: string
  position: number
  question: string
  has_image: boolean
  status: PageStatus
}

export const STATUS_LABEL: Record<PageStatus, string> = {
  draft: '초고',
  review: '검토',
  done: '완료',
}

export const STATUS_ORDER: PageStatus[] = ['draft', 'review', 'done']

export function fileUrl(id: string) {
  return `/api/file/${id}`
}
