// M0-4 리뷰 must 1·2: 조종 주소가 mab 답으로 나가지 않고, 세션·연결을 바꾸는 엔진 옵션·명령은 엔진에 닿지 않는다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { blockedReason, createHandler, redact } from '../src/main/commands.mjs'

const TOKEN = 'a'.repeat(64)
const ENDPOINT = `ws://127.0.0.1:49221/${TOKEN}`

function fakeHandler(engineResult) {
  const calls = []
  const tabs = { activeId: 't1', get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, list: () => [] }
  const engine = {
    run: async (id, endpoint, args) => (calls.push(args), engineResult),
  }
  return { handle: createHandler({ tabs, engine }), calls }
}

test('get cdp-url·connect·stream 은 거절되고 엔진을 부르지 않는다', async () => {
  for (const args of [['get', 'cdp-url'], ['connect', '9222'], ['stream', 'enable'], ['dashboard']]) {
    const { handle, calls } = fakeHandler({ success: true, data: {} })
    const r = await handle({ op: 'run', tab: 't1', args })
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'usage')
    assert.equal(calls.length, 0)
  }
})

test('명령 가운데의 --session·--cdp·--profile 은 거절된다 (= 꼴 포함)', async () => {
  for (const args of [['get', '--session', 'zz', 'title'], ['click', 'x', '--session=zz'], ['get', 'title', '--cdp', '9222'], ['open', 'x', '--profile', 'Default'], ['open', 'x', '--auto-connect']]) {
    const { handle, calls } = fakeHandler({ success: true, data: {} })
    const r = await handle({ op: 'run', tab: 't1', args })
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(calls.length, 0)
  }
  assert.equal(blockedReason(['fill', '#q', 'hello']), null)
  assert.equal(blockedReason(['get', 'title']), null)
})

test('엔진 답·오류에 토큰이 섞여도 mab 답에는 가려져 나간다, lifecycle 은 지운다', async () => {
  const ok = fakeHandler({ success: true, data: { url: ENDPOINT, lifecycle: { cdp: ENDPOINT } } })
  const r1 = await ok.handle({ op: 'run', tab: 't1', args: ['get', 'url'] })
  assert.equal(r1.ok, true)
  assert.ok(!JSON.stringify(r1).includes(TOKEN))
  assert.equal(r1.data.lifecycle, undefined)
  const bad = fakeHandler({ success: false, data: null, error: `connect failed: ${ENDPOINT}` })
  const r2 = await bad.handle({ op: 'run', tab: 't1', args: ['get', 'title'] })
  assert.equal(r2.ok, false)
  assert.ok(!r2.error.includes(TOKEN))
  assert.equal(redact('x', null), 'x')
})
