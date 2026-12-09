// M11-7 must 7 재현 (가짜 탭·가짜 엔진): pick 은 파일을 넣기(chooserFill) 전에 엄격 표지·사람 차례·본 문서 세대를 다시 확인해야 한다.
// 지금 실패해야 함: click 의 엔진 직전 판정을 지난 뒤 chooserWait 가 정상 이벤트를 돌려주는 사이 (가) strictOf 가 true, (나) 사람 차례가 열림(로그인 꼴), (다) 본 문서 세대가 올라도 chooserFill 이 1회 호출된다.
// 지금도 통과해야 함(대조): 바뀐 것이 없으면 chooserFill 1회로 파일이 들어간다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { makeFake } from './m11-7-fake.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm117p-'))
const file = path.join(dir, 'a.txt')
fs.writeFileSync(file, 'x')
test.after(() => fs.rmSync(dir, { recursive: true, force: true }))

function fake(flip) {
  const st = { strict: false, turn: null, gen: 1, fills: [], waits: 0 }
  const f = makeFake({
    strictOf: () => st.strict,
    humanTurnOf: () => st.turn,
    docGenOf: () => st.gen,
    mainDocGenOf: () => st.gen,
    chooserBegin: async () => ({ mark: 0 }),
    chooserEnd: async () => [],
    chooserWait: async () => { st.waits++; flip?.(st); return { backendNodeId: 7, mode: 'selectSingle' } },
    chooserFill: async (_id, ev, files) => (st.fills.push([ev.backendNodeId, files]), true),
  })
  return { ...f, st }
}
test('대조: 바뀐 것이 없으면 pick 은 chooserFill 1회로 성공한다', async () => {
  const { run, st } = fake(null)
  const r = await run(['pick', '#b', 'a.txt'], dir)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(st.fills.length, 1)
})
for (const [name, flip] of [
  ['(가) 엄격 표지(strictOf=true)', (st) => { st.strict = true }],
  ['(나) 사람 차례(로그인 꼴)', (st) => { st.turn = { reason: 'login' } }],
  ['(다) 본 문서 세대 바뀜', (st) => { st.gen = 2 }],
]) {
  test(`${name}가 고르기 기다리는 사이 생기면 chooserFill 은 0회`, async () => {
    const { run, st } = fake(flip)
    const r = await run(['pick', '#b', 'a.txt'], dir)
    console.log(`  [사실:${name}] 기다림 ${st.waits}번 · ok=${r.ok} code=${r.code} · chooserFill ${st.fills.length}회`)
    assert.equal(st.waits, 1, '시험 쪽 문제: chooserWait 까지 가야 함')
    assert.equal(st.fills.length, 0, '바뀐 탭에 파일이 들어감')
    assert.equal(r.ok, false)
  })
}
