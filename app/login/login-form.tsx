'use client'

import { useActionState } from 'react'
import { login, type LoginState } from './actions'

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, null)
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium">
          비밀번호
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          className="w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 outline-none
                     transition focus:border-accent focus:ring-2 focus:ring-accent/15"
        />
      </div>
      <button
        disabled={pending}
        className="glaze w-full rounded-lg bg-accent px-4 py-2.5 font-medium text-white transition hover:bg-accent-deep disabled:opacity-60"
      >
        {pending ? '확인 중…' : '들어가기'}
      </button>
      {state?.error && <p className="text-sm text-warn">{state.error}</p>}
    </form>
  )
}
