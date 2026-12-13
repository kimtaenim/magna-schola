import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  turbopack: { root: __dirname },
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  // 원고 불러오기는 꼭지 수십 개를 한 번에 보낸다 (그림은 따로 올린다)
  experimental: { serverActions: { bodySizeLimit: '4mb' } },
}

export default nextConfig
