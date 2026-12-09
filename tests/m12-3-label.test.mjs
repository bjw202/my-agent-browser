// M12-3(G37): --label 읽기(꼬리에서만)와 핸들러 약속(엄격 탭은 엔진 전 strict_tab, 관문 뒤에만 알림, 동작 아닌 명령은 거절). 앱 없이 가짜 탭·엔진.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { parseArgs } from '../src/cli/mab.mjs'
import { SKILL } from '../src/cli/skill.mjs'

const EP = `ws://127.0.0.1:49231/${'a'.repeat(64)}`
test('--label 은 꼬리에서만 읽고, --tab·--session 과 섞어도 된다', () => {
  const a = parseArgs(['--tab', 't1', 'click', '#b', '--label', '제출 누름'])
  assert.deepEqual([a.req.args, a.req.label], [['click', '#b'], '제출 누름'])
  const b = parseArgs(['click', '#b', '--label=설명', '--tab', 't2', '--session', 'x'])
  assert.deepEqual([b.req.args, b.req.label, b.req.tab, b.req.session], [['click', '#b'], '설명', 't2', 'x'])
  const c = parseArgs(['--tab', 't1', 'fill', '#q', '--label 글'])
  assert.deepEqual([c.req.args, c.req.label], [['fill', '#q', '--label 글'], undefined])
  const d = parseArgs(['--tab', 't1', 'fill', '--label', '#q', '글자'])
  assert.deepEqual(d.req.args, ['fill', '--label', '#q', '글자'])
  assert.equal(Object.hasOwn(a.req, 'label'), true)
  assert.equal(Object.hasOwn(parseArgs(['--tab', 't1', 'click', '#b']).req, 'label'), false)
})
test('--label 에 값이 없으면 한 줄 오류, 탭 동작이 아닌 데 붙여도 오류', () => {
  assert.match(parseArgs(['--tab', 't1', 'click', '#b', '--label']).error, /--label 에 값이 없습니다/)
  assert.match(parseArgs(['--tab', 't1', 'click', '#b', '--label', '  ']).error, /--label 에 값이 없습니다/)
  assert.match(parseArgs(['--tab', 't1', 'handoff', '--label', 'x']).error, /동작 명령/)
  assert.match(parseArgs(['tab', 'list', '--label', 'x']).error, /동작 명령/)
})
function fake({ strict = false, ok = true, human = false } = {}) {
  const calls = []
  const tabs = Object.assign(new EventEmitter(), { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [{ id: 't1' }], takeReceipt: () => ({ popups: [] }), cookieValuesOf: async () => [], allCookieValues: async () => [], strictOf: () => strict, humanTurnOf: () => (human ? { reason: 'login' } : null), lastSecretsOf: () => ['zzpw-77'], passwordInfo: async () => ({ count: 0, values: [], frames: [[]], focused: false }) })
  const engine = { run: async (id, ep, args) => (calls.push(args), ok ? { success: true, data: { clicked: true } } : { success: false, error: 'nope' }) }
  const seen = []
  tabs.on('label', (l) => seen.push(l))
  return { calls, seen, handle: createHandler({ tabs, engine, settleMs: 0, testMode: true }) }
}
const run = (h, args, label) => h({ op: 'run', tab: 't1', args, ...(label !== undefined ? { label } : {}) })
test('성공한 동작은 관문을 지난 설명만 알린다. 답에는 설명이 없다', async () => {
  const s = fake()
  const r = await run(s.handle, ['click', '#b'], '비밀번호 zzpw-77 누름\n둘째 줄')
  assert.equal(r.ok, true)
  assert.equal(s.seen.length, 1)
  assert.ok(!s.seen[0].text.includes('zzpw-77') && s.seen[0].text.includes('<비밀번호 가림>'), s.seen[0].text)
  assert.ok(!s.seen[0].text.includes('\n'))
  assert.ok(!JSON.stringify(r).includes('둘째 줄'))
  const long = await run(s.handle, ['click', '#b'], '가'.repeat(300))
  assert.equal(long.ok, true)
  assert.ok([...s.seen[1].text].length <= 81, String([...s.seen[1].text].length))
  const st = await s.handle({ op: 'label-state' })
  assert.equal(st.data.last.text, s.seen[1].text)
})
test('설명 없는 명령은 답이 같고 알림이 없다, 실패한 명령도 알리지 않는다', async () => {
  const s = fake()
  const a = await run(s.handle, ['click', '#b'])
  const b = await run(s.handle, ['click', '#b'], '설명')
  assert.deepEqual(a, b)
  assert.equal(s.seen.length, 1)
  const f = fake({ ok: false })
  assert.equal((await run(f.handle, ['click', '#b'], '설명')).ok, false)
  assert.equal(f.seen.length, 0)
})
test('로그인한 탭에서 --label 이 붙으면 엔진 전 strict_tab, 같은 명령 설명 없이는 그대로', async () => {
  const s = fake({ strict: true })
  const r = await run(s.handle, ['click', '#b'], '설명')
  assert.deepEqual([r.ok, r.code], [false, 'strict_tab'])
  assert.equal(s.calls.length, 0)
  assert.equal(s.seen.length, 0)
  const plain = await run(s.handle, ['click', '#b'])
  assert.equal(plain.ok, true)
  assert.equal(s.calls.length, 1)
  assert.equal(s.seen.length, 0)
})
test('사람 차례 탭은 지금처럼 거절되고 설명은 없다. 동작 아닌 명령·빈 설명은 usage', async () => {
  const h = fake({ human: true })
  const r = await run(h.handle, ['click', '#b'], '설명')
  assert.equal(r.code, 'human_turn')
  assert.equal(h.seen.length, 0)
  const s = fake()
  assert.equal((await run(s.handle, ['snapshot'], '설명')).code, 'usage')
  assert.equal((await run(s.handle, ['click', '#b'], '  ')).code, 'usage')
  assert.equal(s.calls.length, 0)
})
test('시험 모드 밖에서는 label-state 가 없다', async () => {
  const tabs = Object.assign(new EventEmitter(), { get: () => ({}), list: () => [] })
  const h = createHandler({ tabs, engine: { run: async () => ({}) }, settleMs: 0 })
  assert.equal((await h({ op: 'label-state' })).ok, false)
})
test('mab skill 은 8192바이트 이하이고 --label 한 줄이 있다', () => {
  assert.ok(Buffer.byteLength(SKILL) <= 8192)
  assert.match(SKILL, /--label/)
  assert.match(SKILL, /strict_tab/)
})
