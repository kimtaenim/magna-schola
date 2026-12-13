import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assign, isQuestion, toBlocks, toPages } from './import.ts'

const pages = (s: string) => toPages(assign(toBlocks(s)))

test('가름줄로 나눈 꼭지: 그림 앞은 물음, 뒤는 답', () => {
  const p = pages(`인공지능은 무엇인가?
[그림: 로봇]
도구가 아니라 행위자다.
스스로 결정한다.
---
두 번째 물음?
[그림]
두 번째 답.`)
  assert.equal(p.length, 2)
  assert.equal(p[0].question, '인공지능은 무엇인가?')
  assert.equal(p[0].answer, '도구가 아니라 행위자다.\n스스로 결정한다.')
  assert.equal(p[0].image?.caption, '로봇')
  assert.equal(p[0].image?.src, null)
  assert.equal(p[1].question, '두 번째 물음?')
  assert.equal(p[1].answer, '두 번째 답.')
})

test('머리말(물음:/답:)을 떼고 따른다', () => {
  const p = pages(`물음: 첫 물음
답: 첫 답
덧붙임
Q. 둘째
A. 둘째 답`)
  assert.equal(p.length, 2)
  assert.equal(p[0].question, '첫 물음')
  assert.equal(p[0].answer, '첫 답\n덧붙임')
  assert.equal(p[1].question, '둘째')
})

test('표시 없이 그림만 있을 때: 그림 앞 «?» 단락부터 다음 꼭지', () => {
  const p = pages(`첫 물음?
![a](x.png)
첫 답 하나.
첫 답 둘.
둘째 물음은?
![b](y.png)
둘째 답.`)
  assert.equal(p.length, 2)
  assert.equal(p[0].answer, '첫 답 하나.\n첫 답 둘.')
  assert.equal(p[1].question, '둘째 물음은?')
  assert.equal(p[1].image?.src, 'y.png')
})

test('그림도 표시도 없을 때: «?» 단락이 꼭지를 연다', () => {
  const p = pages(`하나?
답 하나.
둘?
셋이 이어지면?
답 둘.`)
  assert.equal(p.length, 2)
  assert.equal(p[1].question, '둘?\n셋이 이어지면?')
  assert.equal(p[1].answer, '답 둘.')
})

test('«?» 뒤 따옴표', () => {
  assert.ok(isQuestion('“정말일까?”'))
  assert.ok(!isQuestion('정말이다.'))
})

test('한 꼭지에 그림이 둘이면 둘째에서 새 꼭지', () => {
  const p = pages(`물음
[그림]
---
물음2
[그림]
[그림]`)
  assert.equal(p.length, 3)
})
