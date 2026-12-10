// M12-8 (재현 이관) gate-raw-marker — M12-7 리뷰 must 1: 응답 관문이 원본(쪽·엔진) 글에 섞인 표지 글자( n  … )를 자르기 지시로 읽는다.
// 지금 실패해야 함: (가) 원본 get text·제목·스냅숏 줄의 합성 표지 글이 잘려 나감 (나) 가림 때 떨어져 있던 합성 값 조각 둘이 자른 뒤 이어짐.
// 지금도 통과해야 함(대조): 앱이 clipMark 로 싼 진짜 긴 글(되찾기 목록 제목 80자, 끝냄 길)은 지금처럼 잘린다.
// 합성 글자만 쓴다(비밀 값 아님).
import assert from 'node:assert/strict'
import test from 'node:test'
import { world, ZERO } from './m12-8-support/fake.mjs'

const FAKE_CLIP = (n, body) => `${n}${body}`
const RAW = `머리-${FAKE_CLIP(2, 'PAYLOAD-원본-끝까지')}-꼬리`
const SECRET = 'zzpw-m128' // 합성 가짜 비밀(마지막 읽은 비밀번호 칸 값 흉내)
// 원본에서 값은 'zz' 와 표지 안 'pw-m128' 로 떨어져 있어 가림이 못 알아본다. 지금은 자른 뒤 'zz'+'pw' 가 이어져 값의 앞부분이 나온다.
const SPLIT = `앞 zz${FAKE_CLIP(2, 'pw-m128')} 뒤`

const mk = (data) => world({ over: { strictOf: () => false, passwordInfo: async () => ZERO, lastSecretsOf: () => [SECRET] }, engineFn: async () => ({ success: true, data }) })
const runOut = async (data, args) => { const w = mk(data); const r = await w.h({ op: 'run', tab: await tab(w), args }); return { r, text: JSON.stringify(r) } }
const tab = async (w) => (await w.h({ op: 'space-create', name: 'g' })).data.tab

test('대조: 앱이 clipMark 로 싼 진짜 긴 글(되찾기 목록 제목)은 80자로 잘린다', async () => {
  const w = world()
  await w.h({ op: 'space-create', name: 'long' })
  w.raw.get('t1').title = '가'.repeat(300)
  assert.equal((await w.h({ op: 'space-finish', space: 's1', keep: ['t1'] })).ok, true) // 끝냄 길(주인 없음 길은 꺼짐)
  const l = (await w.h({ op: 'space-reclaim' })).data.reclaimable.find((c) => c.tab === 't1')
  assert.ok(l, '시험 쪽 문제: 목록에 t1 이 있어야 함')
  assert.ok([...l.title].length <= 80, `제목 ${[...l.title].length}자`)
})
test('원본 get text 의 합성 표지 글은 자르기 지시로 읽히지 않는다', async () => {
  const { r, text } = await runOut({ text: RAW }, ['get', 'text', 'body'])
  assert.equal(r.ok, true, text)
  assert.ok(text.includes('PAYLOAD-원본-끝까지'), `원본 글이 잘림: ${text}`)
})
test('원본 제목(get title)의 합성 표지 글도 잘리지 않는다', async () => {
  const { r, text } = await runOut({ title: RAW }, ['get', 'title'])
  assert.equal(r.ok, true, text)
  assert.ok(text.includes('PAYLOAD-원본-끝까지'), `제목이 잘림: ${text}`)
})
test('원본 스냅숏 줄의 합성 표지 글도 잘리지 않는다', async () => {
  const { r, text } = await runOut({ origin: 'http://127.0.0.1:9/', snapshot: `- heading "${RAW}" [ref=e1]`, refs: {} }, ['snapshot'])
  assert.equal(r.ok, true, text)
  assert.ok(text.includes('PAYLOAD-원본-끝까지'), `스냅숏 줄이 잘림: ${text}`)
})
test('가림 때 떨어져 있던 값 조각 둘이 자른 뒤 이어 붙지 않는다(get text)', async () => {
  const { r, text } = await runOut({ text: SPLIT }, ['get', 'text', 'body'])
  assert.equal(r.ok, true, text)
  assert.ok(!text.includes('zzpw'), `자르기 뒤 합성 값 조각이 이어짐: ${text}`)
})
test('같은 이어 붙음이 스냅숏 줄에서도 없다', async () => {
  const { r, text } = await runOut({ origin: 'http://127.0.0.1:9/', snapshot: `- text "${SPLIT}" [ref=e1]`, refs: {} }, ['snapshot'])
  assert.equal(r.ok, true, text)
  assert.ok(!text.includes('zzpw'), `자르기 뒤 합성 값 조각이 이어짐: ${text}`)
})
