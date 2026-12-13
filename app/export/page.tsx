import { TopBar } from '@/components/top-bar'
import { ExportView } from '@/components/export-view'
import { requireAuth } from '@/lib/auth'
import { loadLayout, loadPages, loadParts } from '@/lib/data'

export default async function ExportPage({ searchParams }: { searchParams: Promise<{ part?: string }> }) {
  await requireAuth()
  const { part } = await searchParams
  const [parts, pages, layout] = await Promise.all([loadParts(), loadPages(), loadLayout()])
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar partId={parts.some((p) => p.id === part) ? part : undefined} here="export" />
      <ExportView parts={parts} pages={pages.map((p) => ({ ...p, updated_at: String(p.updated_at) }))} layout={layout} initialPart={part ?? 'all'} />
    </div>
  )
}
