import 'server-only'

import { createHmac, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

/**
 * 문 하나, 열쇠 하나.
 *
 * 책 한 권을 몇 사람이 같이 만드는 도구라 계정을 두지 않는다. 배포 환경변수
 * APP_PASSWORD 에 비밀번호를 넣고, 그걸 아는 사람만 들어온다. 쿠키에는 비밀번호가 아니라
 * 비밀번호로 서명한 값만 담는다 — 비밀번호를 바꾸면 모든 기기가 다시 로그인해야 한다.
 *
 * 개발 중(npm run dev)에 비밀번호가 없으면 문을 열어 둔다. 배포본에서 비밀번호가 없으면
 * 로그인 화면이 설정 안내를 띄우고 아무도 들이지 않는다.
 */
export const SESSION_COOKIE = 'ms_session'
const DAYS = 60

function password() {
  return process.env.APP_PASSWORD || ''
}

export function passwordConfigured() {
  return Boolean(password())
}

function openForDev() {
  return !password() && process.env.NODE_ENV !== 'production'
}

function token(pw: string) {
  return createHmac('sha256', pw).update('magna-schola/session/v1').digest('hex')
}

function same(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export async function isAuthed() {
  // 늘 요청 때 그린다 — 빌드 때 미리 그려 두면 원고가 굳어 버린다
  await connection()
  if (openForDev()) return true
  const pw = password()
  if (!pw) return false
  const jar = await cookies()
  const v = jar.get(SESSION_COOKIE)?.value
  return Boolean(v && same(v, token(pw)))
}

/** 페이지용. 아니면 로그인 화면으로. */
export async function requireAuth() {
  if (!(await isAuthed())) redirect('/login')
}

/** 서버 액션용. 아니면 던진다. */
export async function assertAuth() {
  if (!(await isAuthed())) throw new Error('로그인이 필요합니다.')
}

export async function signIn(pw: string) {
  const real = password()
  if (!real || !same(token(pw), token(real))) return false
  const jar = await cookies()
  jar.set(SESSION_COOKIE, token(real), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: DAYS * 86400,
  })
  return true
}

export async function signOutNow() {
  const jar = await cookies()
  jar.delete(SESSION_COOKIE)
}
