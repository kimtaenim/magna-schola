import { BookProvider } from '@/components/book-context'
import { TopBar } from '@/components/top-bar'
import { Workspace } from '@/components/workspace'
import { requireAuth } from '@/lib/auth'
import { loadLayout, loadLines, loadPages, loadParts } from '@/lib/data'
import { notFound } from 'next/navigation'

// 클로드 도우미(부 전체 점검 등)가 길게 걸릴 수 있다
export const maxDuration = 300

export default async function PartPage({ params }: { params: Promise<{ partId: string }> }) {
  await requireAuth()
  const { partId } = await params
  if (!/^[0-9a-f-]{36}$/i.test(partId)) notFound()

  const [parts, lines, pages, layout] = await Promise.all([loadParts(), loadLines(), loadPages(partId), loadLayout()])
  if (!parts.some((p) => p.id === partId)) notFound()

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar partId={partId} here="edit" />
      <BookProvider parts={parts} partId={partId} lines={lines} pages={pages.map(plain)} layout={layout}>
        <Workspace />
      </BookProvider>
    </div>
  )
}

/** Date 를 글자로 — 클라이언트로 넘길 수 있게 */
function plain<T extends { updated_at: unknown }>(p: T): T {
  return { ...p, updated_at: new Date(p.updated_at as string).toISOString() }
}
