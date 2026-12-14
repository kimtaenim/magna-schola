import type { MetadataRoute } from 'next'

/** 휴대폰 «홈 화면에 추가» 때 쓰는 이름과 아이콘 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'magna schola — 위대한 수업',
    short_name: '위대한 수업',
    start_url: '/',
    display: 'standalone',
    background_color: '#f5f8fc',
    theme_color: '#1140c8',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
