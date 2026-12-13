import { isAuthed, passwordConfigured } from '@/lib/auth'
import { isDbConfigured } from '@/lib/db'
import { redirect } from 'next/navigation'
import { LoginForm } from './login-form'

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams
  if (passwordConfigured() && (await isAuthed())) redirect(next || '/')

  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-14">
      <div className="w-full max-w-sm">
        <div className="mb-9">
          <h1 className="font-serif text-3xl tracking-tight lowercase">magna schola</h1>
          <p className="mt-1 text-xs tracking-wide text-accent">위대한 수업 · 책 편집실</p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            한 꼭지가 한 쪽. 물음, 그림, 답.
          </p>
        </div>

        {!isDbConfigured() ? (
          <Notice title="데이터베이스가 아직 없습니다">
            배포한 곳의 환경변수에 <code className="text-ink">DATABASE_URL</code> 이 들어와야 합니다. 베르셀이라면
            Storage 에서 Neon 을 붙이면 자동으로 들어옵니다.
          </Notice>
        ) : !passwordConfigured() ? (
          <Notice title="비밀번호가 아직 없습니다">
            배포한 곳의 환경변수에 <code className="text-ink">APP_PASSWORD</code> 를 넣고 다시 배포하세요. 그 비밀번호를 아는
            사람만 들어옵니다.
          </Notice>
        ) : (
          <LoginForm next={next ?? '/'} />
        )}
      </div>
    </main>
  )
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <h2 className="text-sm font-bold">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">{children}</p>
    </div>
  )
}
