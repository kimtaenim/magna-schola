import { requireAuth } from '@/lib/auth'
import { loadParts } from '@/lib/data'
import { redirect } from 'next/navigation'

/** 들어오면 첫머리(또는 첫 부)로 바로 간다. */
export default async function Home() {
  await requireAuth()
  const parts = await loadParts()
  if (parts[0]) redirect(`/p/${parts[0].id}`)
  return <main className="p-10 text-muted">부가 없습니다.</main>
}
