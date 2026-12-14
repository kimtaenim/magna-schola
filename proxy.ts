import { NextResponse, type NextRequest } from 'next/server'

/**
 * 쿠키가 «있는지»만 본다. 값이 맞는지는 각 페이지·액션의 isAuthed() 가 확인한다.
 * 개발 중 비밀번호 없이 열어 둘 때는 쿠키가 없어도 통과시킨다.
 */
const SESSION_COOKIE = 'ms_session'
const PUBLIC = ['/login']

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const open = !process.env.APP_PASSWORD && process.env.NODE_ENV !== 'production'
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + '/'))
  const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value)

  if (!open && !hasCookie && !isPublic) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 })
    }
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`
    return NextResponse.redirect(url)
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
