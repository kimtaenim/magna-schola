/**
 * 그림 파일 머리에서 실제 가로 · 세로를 읽는다 (JPEG · PNG · GIF · WebP).
 * JPEG 의 EXIF 방향(90°·270°)이 있으면 보이는 대로 가로세로를 바꿔 준다.
 */
export function imageDims(b: Uint8Array): { width: number; height: number } | null {
  const u16 = (i: number, le = false) => (le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1])
  const u32 = (i: number, le = false) =>
    le ? (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0 : ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
  if (b.length < 24) return null
  // PNG
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { width: u32(16), height: u32(20) }
  // GIF
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { width: u16(6, true), height: u16(8, true) }
  // WebP
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    const kind = String.fromCharCode(b[12], b[13], b[14], b[15])
    if (kind === 'VP8 ') return { width: u16(26, true) & 0x3fff, height: u16(28, true) & 0x3fff }
    if (kind === 'VP8L') {
      const n = u32(21, true)
      return { width: (n & 0x3fff) + 1, height: ((n >> 14) & 0x3fff) + 1 }
    }
    if (kind === 'VP8X') return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }
    return null
  }
  // JPEG
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    let orientation = 1
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++
        continue
      }
      const m = b[i + 1]
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
        i += 2
        continue
      }
      const len = u16(i + 2)
      // EXIF 방향
      if (m === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
        const t = i + 10
        const le = b[t] === 0x49
        const ifd = t + u32(t + 4, le)
        const n = u16(ifd, le)
        for (let k = 0; k < n; k++) {
          const e = ifd + 2 + k * 12
          if (e + 10 > b.length) break
          if (u16(e, le) === 0x0112) orientation = u16(e + 8, le)
        }
      }
      // SOF0~SOF15 (DHT · JPG · DAC 빼고)
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        const height = u16(i + 5)
        const width = u16(i + 7)
        return orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height }
      }
      i += 2 + len
    }
  }
  return null
}

/** JPEG 의 EXIF 방향 값 (1 = 그대로). JPEG 가 아니거나 없으면 1 */
export function exifOrientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1
  const u16 = (i: number, le = false) => (le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1])
  const u32 = (i: number, le = false) =>
    le ? (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0 : ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
  let i = 2
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return 1
    const m = b[i + 1]
    const len = u16(i + 2)
    if (m === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      const t = i + 10
      const le = b[t] === 0x49
      const ifd = t + u32(t + 4, le)
      const n = u16(ifd, le)
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12
        if (e + 10 > b.length) break
        if (u16(e, le) === 0x0112) return u16(e + 8, le)
      }
      return 1
    }
    if (m === 0xda) return 1
    i += 2 + len
  }
  return 1
}
