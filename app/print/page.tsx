import { PrintView } from '@/components/print-view'
import { requireAuth } from '@/lib/auth'
import { loadLayout, loadPages, loadParts } from '@/lib/data'

export const metadata = { title: 'PDF 만들기 — magna schola' }

export default async function PrintPage({ searchParams }: { searchParams: Promise<{ part?: string; auto?: string }> }) {
  await requireAuth()
  const { part, auto } = await searchParams
  const [parts, pages, layout] = await Promise.all([loadParts(), loadPages(), loadLayout()])
  return (
    <PrintView
      parts={parts}
      pages={pages.map((p) => ({ ...p, updated_at: String(p.updated_at) }))}
      layout={layout}
      part={part ?? 'all'}
      auto={auto === '1'}
    />
  )
}
