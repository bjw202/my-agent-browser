// M10-1-check must #4: 자물쇠를 기다린 뒤 엔진에 보내기 직전에 엄격 분류(D-18)와 문서 세대도 다시 본다(D-19 가를 넓힘).
// 앞선 일 = 칸 있는 쪽 snapshot(독점 자물쇠). 뒤에 온 `get attr`(분류표 strict 칸: 로그인 안 한 탭에서만 되는 명령)이 자물쇠를 기다리는 사이 엄격 표지/문서 세대가 바뀐다.
// 기대: 엔진 송신 0회, strict_tab 또는 doc_changed. 실제 페이지·자격 증명 없이 가짜 탭·엔진.
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, setup, sleep } from '../../../tests/m9-6-fake.mjs'

const page = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('fa', 'http://a.test:81', [item('heading', 'CELL A'), item('button', 'Btn A')]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B')]),
  ])

async function scenario(change) {
  let strict = false
  let gen = 1
  const state = { delay: 1 }
  const { run, eng } = setup(page(), { strictOf: () => strict, docGenOf: () => gen }, state)
  await run(['snapshot'])
  eng.log.length = 0
  state.delay = 40
  const holder = run(['snapshot']) // 칸을 도는 독점 일
  await sleep(60)
  const queued = run(['get', 'attr', '#x', 'id']) // 자물쇠를 기다린다
  await sleep(60)
  if (change === 'strict') strict = true
  if (change === 'doc') gen = 2
  state.delay = 1
  const [, q] = await Promise.all([holder, queued])
  const sent = eng.log.filter((l) => l.args[0] === 'get' && l.args[1] === 'attr' && l.args[2] === '#x')
  return { q, sent }
}

test('#4 기다리는 사이 탭이 엄격(로그인한 탭)이 되면 get attr 은 엔진에 가지 않고 strict_tab', async () => {
  const { q, sent } = await scenario('strict')
  assert.equal(sent.length, 0, `엔진에 get attr 이 갔다: ${JSON.stringify(sent.map((s) => s.args))}`)
  assert.equal(q.ok, false, JSON.stringify(q))
  assert.ok(['strict_tab', 'doc_changed'].includes(q.code), JSON.stringify(q).slice(0, 200))
})

test('#4 기다리는 사이 문서 세대가 바뀌면 get attr 은 엔진에 가지 않고 doc_changed', async () => {
  const { q, sent } = await scenario('doc')
  assert.equal(sent.length, 0, `엔진에 get attr 이 갔다: ${JSON.stringify(sent.map((s) => s.args))}`)
  assert.equal(q.ok, false, JSON.stringify(q))
  assert.equal(q.code, 'doc_changed', JSON.stringify(q).slice(0, 200))
})

test('#4 대조: 기다리는 동안 아무것도 안 바뀌면 get attr 은 그대로 엔진에 간다', async () => {
  const { q, sent } = await scenario('none')
  assert.equal(q.ok, true, JSON.stringify(q).slice(0, 200))
  assert.equal(sent.length, 1)
})
