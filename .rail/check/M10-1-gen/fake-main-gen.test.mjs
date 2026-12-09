// M10-1-gen 가짜 탭·엔진 시험 (판정 B, 조정자 2026-12-09): 앱이 세대를 견주는 두 자리(① 늦은 요소를 기다리는 탐침 quietGuard, ② 엔진 직전 rawRun 의 recheckFrameSend)는
// "본 문서 세대" `mainDocGenOf` 만 견준다. 칸 적재는 `docGenOf` 만 올리고 `mainDocGenOf` 는 올리지 않는다. 가짜 탭에 mainDocGenOf 가 없으면 docGenOf 로 엄하게 견준다.
// 알게 된 것(리더 보고용): click·fill 은 분류표에서 allow 칸이라 ②(gctx.guarded)를 타지 않는다. click 의 헛거절은 ①에서 나온다(탐침이 도는 사이 docGenOf 가 올라 곧바로 doc_changed).
// 그래서 ① 은 click·fill 로, ② 는 guarded 명령(get attr, must4 와 같은 꼴: 앞 일이 자물쇠를 쥔 사이 뒤 명령이 기다림)으로 시험한다.
//  [지금 실패해야 함] A1 click·A2 fill(일반 칸, 엄격 표지 안 오름): 탐침 사이 docGenOf 만 오르고 mainDocGenOf 는 그대로면 엔진에 간다(송신 1회, ok).
//  [지금 실패해야 함] B1 get attr(②): 자물쇠 기다리는 사이 docGenOf 만 오르면 엔진에 간다(송신 1회, ok).
//  [지금도 통과] A3 mainDocGenOf 도 오르면 click 은 엔진 0회·doc_changed. A4 mainDocGenOf 없는 가짜 탭에서 docGenOf 만 올라도 엔진 0회·doc_changed. B2·B3 get attr 도 같은 둘. 대조: 안 바뀌면 엔진에 간다.
// 실제 페이지·자격 증명 없음. fill 에 넣는 글자는 아무 글자(비밀값 아님).
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, setup, sleep } from '../../../tests/m9-6-fake.mjs'

const page = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('fa', 'http://a.test:81', [item('heading', 'CELL A'), item('button', 'Btn A')]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B')]),
  ])

const gens = (hasMain) => {
  const g = { gen: 1, main: 1 }
  const tab = { docGenOf: () => g.gen }
  if (hasMain) tab.mainDocGenOf = () => g.main
  const bump = (change) => {
    if (change === 'cell' || change === 'main') g.gen++
    if (change === 'main') g.main++
  }
  return { tab, bump }
}

// ① 탐침 꼴: 첫 탐침이 도는 사이 세대가 바뀌고 "아직 없음"을 돌려주며, 다음 탐침에서 요소가 보인다.
async function probeScenario(cmd, change, hasMain = true) {
  const { tab, bump } = gens(hasMain)
  let calls = 0
  tab.elementProbe = async () => {
    calls++
    await sleep(30)
    if (calls === 1) { bump(change); return { count: 0, quietMs: 0 } }
    return { count: 1, quietMs: 0 }
  }
  const { run, eng } = setup(page(), tab, { delay: 1 })
  const q = await run(cmd)
  const sent = eng.log.filter((l) => l.args[0] === cmd[0] && l.args[1] === cmd[1])
  return { q, sent, eng }
}

// ② 엔진 직전 꼴(must4 와 같음): 앞 일(칸 도는 snapshot)이 자물쇠를 쥔 사이 뒤 guarded 명령이 기다리고, 그 사이 세대가 바뀐다.
async function lockScenario(change, hasMain = true) {
  const { tab, bump } = gens(hasMain)
  const state = { delay: 1 }
  const cmd = ['get', 'attr', '#x', 'id']
  const { run, eng } = setup(page(), tab, state)
  await run(['snapshot'])
  eng.log.length = 0
  state.delay = 40
  const holder = run(['snapshot'])
  await sleep(60)
  const queued = run(cmd)
  await sleep(60)
  bump(change)
  state.delay = 1
  const [, q] = await Promise.all([holder, queued])
  const sent = eng.log.filter((l) => l.args[0] === 'get' && l.args[1] === 'attr' && l.args[2] === '#x')
  return { q, sent }
}

const notChanged = (q) => assert.notEqual(q.code, 'doc_changed', `칸 적재만으로 doc_changed: ${JSON.stringify(q).slice(0, 200)}`)

test('A1 [지금 실패해야 함] 탐침 사이 칸 적재(docGenOf 만 오름)로는 click 이 헛거절되지 않고 엔진에 간다', async () => {
  const { q, sent } = await probeScenario(['click', '#late'], 'cell')
  notChanged(q)
  assert.equal(q.ok, true, JSON.stringify(q).slice(0, 200))
  assert.equal(sent.length, 1, `엔진 click 송신 ${sent.length}회`)
})

test('A2 [지금 실패해야 함] 탐침 사이 칸 적재로는 일반 칸 fill 도 헛거절되지 않고 엔진에 간다', async () => {
  const { q, sent, eng } = await probeScenario(['fill', '#name', 'abc'], 'cell')
  notChanged(q)
  assert.equal(q.ok, true, JSON.stringify(q).slice(0, 200))
  assert.equal(sent.length, 1, `엔진 fill 송신 ${sent.length}회`)
  assert.equal(eng.fills.length, 1)
})

test('A3 [지금도 통과] 탐침 사이 mainDocGenOf 가 오르면 click 은 엔진 0회·doc_changed', async () => {
  const { q, sent } = await probeScenario(['click', '#late'], 'main')
  assert.equal(sent.length, 0, `엔진에 click 이 갔다: ${JSON.stringify(sent.map((s) => s.args))}`)
  assert.equal(q.ok, false, JSON.stringify(q).slice(0, 200))
  assert.equal(q.code, 'doc_changed', JSON.stringify(q).slice(0, 200))
})

test('A4 [지금도 통과] mainDocGenOf 가 없는 가짜 탭에서 docGenOf 만 올라도 click 은 엔진 0회·doc_changed', async () => {
  const { q, sent } = await probeScenario(['click', '#late'], 'cell', false)
  assert.equal(sent.length, 0, `엔진에 click 이 갔다: ${JSON.stringify(sent.map((s) => s.args))}`)
  assert.equal(q.ok, false, JSON.stringify(q).slice(0, 200))
  assert.equal(q.code, 'doc_changed', JSON.stringify(q).slice(0, 200))
})

test('A5 대조 [지금도 통과] 탐침 사이 아무것도 안 바뀌면 click 은 엔진에 간다', async () => {
  const { q, sent } = await probeScenario(['click', '#late'], 'none')
  assert.equal(q.ok, true, JSON.stringify(q).slice(0, 200))
  assert.equal(sent.length, 1)
})

test('B1 [지금 실패해야 함] 자물쇠 기다리는 사이 칸 적재(docGenOf 만 오름)로는 get attr 이 헛거절되지 않고 엔진에 간다', async () => {
  const { q, sent } = await lockScenario('cell')
  notChanged(q)
  assert.equal(q.ok, true, JSON.stringify(q).slice(0, 200))
  assert.equal(sent.length, 1, `엔진 get attr 송신 ${sent.length}회`)
})

test('B2 [지금도 통과] 자물쇠 기다리는 사이 mainDocGenOf 가 오르면 get attr 은 엔진 0회·doc_changed', async () => {
  const { q, sent } = await lockScenario('main')
  assert.equal(sent.length, 0, `엔진에 get attr 이 갔다: ${JSON.stringify(sent.map((s) => s.args))}`)
  assert.equal(q.code, 'doc_changed', JSON.stringify(q).slice(0, 200))
})

test('B3 [지금도 통과] mainDocGenOf 없는 가짜 탭에서 docGenOf 만 올라도 get attr 은 엔진 0회·doc_changed(must4 와 같은 뜻)', async () => {
  const { q, sent } = await lockScenario('cell', false)
  assert.equal(sent.length, 0, `엔진에 get attr 이 갔다: ${JSON.stringify(sent.map((s) => s.args))}`)
  assert.equal(q.code, 'doc_changed', JSON.stringify(q).slice(0, 200))
})
