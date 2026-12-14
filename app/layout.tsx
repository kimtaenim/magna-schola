import type { Metadata, Viewport } from 'next'
import { Noto_Sans_KR, Noto_Serif_KR } from 'next/font/google'
import './globals.css'

const sans = Noto_Sans_KR({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-noto-sans-kr',
  display: 'swap',
})

/** 본문 명조. 굵기는 물음(600)과 답(400) 둘 */
const serif = Noto_Serif_KR({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-noto-serif-kr',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'magna schola — 위대한 수업',
  description: 'EBS 위대한 수업 책 편집실 — 물음 · 그림 · 답',
  appleWebApp: { capable: true, title: '위대한 수업', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // 아이폰: 쪽 글을 누를 때 화면이 저절로 확대되지 않게 (손가락 확대는 그대로 됨)
  maximumScale: 1,
  themeColor: '#f5f8fc',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${sans.variable} ${serif.variable}`}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  )
}
