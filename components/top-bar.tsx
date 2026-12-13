import { logout } from '@/app/login/actions'
import { passwordConfigured } from '@/lib/auth'
import Link from 'next/link'

/** 맨 위 남색 띠 — Scribimus 와 같은 자리, 같은 색 */
export function TopBar({ partId, here }: { partId?: string; here: 'edit' | 'export' }) {
  const link = (on: boolean) =>
    `rounded-md px-2.5 py-1.5 text-sm transition ${on ? 'bg-white/20 text-white' : 'text-white/80 hover:bg-white/15 hover:text-white'}`
  return (
    <header className="glaze no-print flex shrink-0 items-center gap-3 bg-accent px-3 py-2 text-white">
      <Link href="/" className="flex items-baseline gap-2 rounded-md px-1.5 py-0.5 hover:bg-white/10">
        <span className="font-serif text-[15px] font-semibold tracking-tight !text-white lowercase">magna schola</span>
        <span className="hidden text-xs text-white/70 sm:inline">위대한 수업</span>
      </Link>
      <nav className="ml-auto flex shrink-0 items-center gap-1">
        <Link href={partId ? `/p/${partId}` : '/'} className={link(here === 'edit')}>
          편집
        </Link>
        <Link href={partId ? `/export?part=${partId}` : '/export'} className={link(here === 'export')}>
          내보내기
        </Link>
        {passwordConfigured() && (
          <form action={logout}>
            <button className="rounded-md px-2 py-1.5 text-sm text-white/60 transition hover:bg-white/15 hover:text-white">나가기</button>
          </form>
        )}
      </nav>
    </header>
  )
}
