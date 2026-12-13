'use server'

import { signIn, signOutNow } from '@/lib/auth'
import { redirect } from 'next/navigation'

export type LoginState = { error: string } | null

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const pw = String(form.get('password') ?? '')
  const next = String(form.get('next') ?? '/')
  if (!(await signIn(pw))) return { error: '비밀번호가 맞지 않습니다.' }
  redirect(next.startsWith('/') && !next.startsWith('//') ? next : '/')
}

export async function logout() {
  await signOutNow()
  redirect('/login')
}
