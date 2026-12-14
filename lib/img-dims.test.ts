import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { imageDims } from './img-dims.ts'

test('PNG · JPEG 머리에서 가로세로', () => {
  const png = new Uint8Array(readFileSync(new URL('../app/icon.png', import.meta.url)))
  assert.deepEqual(imageDims(png), { width: 512, height: 512 })
  const jpg = new Uint8Array(readFileSync(new URL('../app/apple-icon.png', import.meta.url)))
  assert.ok(imageDims(jpg))
  // 가로로 긴 JPEG (SOF0 만 있는 최소 머리)
  const j = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x02, 0x99, 0x03, 0xb3, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9, 0, 0, 0])
  assert.deepEqual(imageDims(j), { width: 947, height: 665 })
})
