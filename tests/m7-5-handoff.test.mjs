// M7-5: 손으로 넘기기·되찾기(handoff / takeover). 앱 없이 가짜 탭·가짜 엔진으로 commands·mab·mab js 의 약속만 본다(앱을 띄우지 않는다).
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { HumanTurns, createHandler } from '../src/main/commands.mjs'
import { parseArgs } from '../src/cli/mab.mjs'
import { runScript } from '../src/cli/script.mjs'

const ENDPOINT = `ws://127.0.0.1:49250/${'e'.repeat(64)}`
const PW = 'FAKE-pw-for-test-2222'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function fake({ testMode = false, pw = 0 } = {}) {
  const state = { pw, url: 'http://127.0.0.1:1/work' }
  const calls = []
  const human = new HumanTurns({ count: async () => state.pw, urlOf: () => state.url })
  const tabs = {
    get: (id) => (id === 't1' || id === 't2' ? {} : null), endpointOf: () => ENDPOINT, dialogOf: () => null, urlOf: () => state.url, takeReceipt: () => ({}),
    helperOriginOf: () => state.url,
    list: () => ['t1', 't2'].map((id) => ({ id, humanTurn: human.turnOf(id) ? { reason: human.turnOf(id).reason, note: human.turnOf(id).note } : undefined })),
    passwordInfo: async () => ({ count: state.pw, values: state.pw ? [PW] : [], focused: false }),
    humanTurnOf: (id) => human.turnOf(id),
    waitHuman: (id, ms) => human.wait(id, ms),
    humanDone: (id, o) => human.done(id, o),
    humanHandoff: (id, note) => human.open(id, 'handoff', state.url, note),
    humanTakeover: (id) => human.takeover(id),
  }
  const engine = { run: async (id, ep, args) => (calls.push([id, ...args]), { success: true, data: { title: 'x' } }) }
  const handle = createHandler({ tabs, engine, settleMs: 0, testMode })
  return { handle, human, calls, state }
}
const run = (h, args, extra = {}, tab = 't1') => h({ op: 'run', tab, args, ...extra })

test('handoff: 탭 목록에 사람 차례·까닭 handoff·메모, 동작은 human_turn, 읽기는 됨', async () => {
  const f = fake()
  const r = await f.handle({ op: 'handoff', tab: 't1', note: '결재 확인해 주세요' })
  assert.equal(r.ok, true)
  const t1 = (await f.handle({ op: 'tab-list' })).data.tabs.find((t) => t.id === 't1')
  assert.equal(t1.humanTurn.reason, 'handoff')
  assert.equal(t1.humanTurn.note, '결재 확인해 주세요')
  const bad = await run(f.handle, ['click', '#a'])
  assert.equal(bad.code, 'human_turn')
  assert.ok(bad.error.includes('mab --tab t1 wait-human'))
  assert.equal((await run(f.handle, ['get', 'title'])).ok, true)
  assert.equal((await run(f.handle, ['click', '#a'], {}, 't2')).ok, true, '다른 탭은 그대로')
})

test('handoff: 이미 사람 차례면 거절(메모는 안 바뀜), 비밀번호가 메모에 들면 답·탭 목록에서 가려짐', async () => {
  const f = fake({ pw: 1 })
  const r = await f.handle({ op: 'handoff', tab: 't1', note: `비번 ${PW} 입니다` })
  assert.equal(r.ok, true)
  assert.ok(!JSON.stringify(r).includes(PW))
  assert.ok(!JSON.stringify(await f.handle({ op: 'tab-list' })).includes(PW))
  const again = await f.handle({ op: 'handoff', tab: 't1', note: '다른 메모' })
  assert.equal(again.ok, false)
  assert.match(again.error, /이미 사람 차례/)
  assert.match(again.error, /handoff/)
  assert.equal(f.human.turnOf('t1').note, `비번 ${PW} 입니다`)
  assert.equal((await f.handle({ op: 'handoff', tab: 't9' })).code, 'no_tab')
  assert.equal((await f.handle({ op: 'handoff' })).code, 'need_tab')
})

test('도우미 done 으로 wait-human 이 풀림(handoff 는 비밀번호 칸이 보여도 풀림), 도우미 표지는 시험 모드에서만 동작을 지남', async () => {
  const f = fake({ testMode: true, pw: 1 })
  await f.handle({ op: 'handoff', tab: 't1', note: 'm' })
  assert.equal((await run(f.handle, ['click', '#a'], { helper: true })).ok, true, 'helperAllowed 를 그대로 지남')
  const waiting = f.handle({ op: 'wait-human', tab: 't1', timeoutMs: 5000 })
  await sleep(20)
  assert.equal((await f.handle({ op: 'human-done', tab: 't1', helper: true })).data.released, true)
  const w = await waiting
  assert.equal(w.ok, true)
  assert.equal(w.data.waited, true)
  assert.equal(f.human.turnOf('t1'), null)
  const off = fake({ testMode: false })
  await off.handle({ op: 'handoff', tab: 't1' })
  assert.equal((await run(off.handle, ['click', '#a'], { helper: true })).code, 'secret_input')
})

test('takeover: handoff 탭은 곧바로 풀고 기다리던 wait-human 도 풀림', async () => {
  const f = fake()
  await f.handle({ op: 'handoff', tab: 't1' })
  const waiting = f.handle({ op: 'wait-human', tab: 't1', timeoutMs: 5000 })
  await sleep(20)
  const r = await f.handle({ op: 'takeover', tab: 't1' })
  assert.equal(r.ok, true)
  assert.equal(r.data.tookOver, true)
  assert.equal((await waiting).data.waited, true)
  assert.equal(f.human.turnOf('t1'), null)
  assert.equal((await run(f.handle, ['click', '#a'])).ok, true)
})

test('takeover: 풀림으로 생긴 사람 차례는 human_turn 한 줄로 거절, 사람 차례가 아니면 쓰는 법 오류', async () => {
  const f = fake()
  f.human.open('t1', 'newPasswordField', 'http://x/work')
  const r = await f.handle({ op: 'takeover', tab: 't1' })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'human_turn')
  assert.match(r.error, /다 했음/)
  assert.ok(!r.error.includes('\n'))
  assert.ok(f.human.turnOf('t1'), '거절하면 사람 차례가 그대로')
  const none = await f.handle({ op: 'takeover', tab: 't2' })
  assert.equal(none.code, 'usage')
})

test('space handoff·takeover 의 답은 탭 명령을 가리킨다', async () => {
  const f = fake()
  for (const op of ['space-handoff', 'space-takeover']) {
    const r = await f.handle({ op, space: 's1' })
    assert.ok(r.error.includes('mab --tab <id> handoff') && r.error.includes('takeover'))
  }
})

test('mab 명령 나누기', () => {
  assert.deepEqual(parseArgs(['--tab', 't3', 'handoff', '결재', '확인']).req, { op: 'handoff', tab: 't3', note: '결재 확인' })
  assert.deepEqual(parseArgs(['--tab', 't3', 'handoff']).req, { op: 'handoff', tab: 't3' })
  assert.deepEqual(parseArgs(['--tab', 't3', 'takeover']).req, { op: 'takeover', tab: 't3' })
  assert.ok(parseArgs(['--tab', 't3', 'takeover', 'x']).error)
  assert.ok(parseArgs(['handoff']).error, '--tab 없이는 거절')
})

test('mab js 걸음은 명령과 같은 요청을 보낸다', async () => {
  const sent = []
  const send = async (r) => (sent.push(r), { ok: true, data: { ok: 1 } })
  await runScript("const p = tab('t3'); await p.handoff('메모'); await p.handoff(); await p.takeover()", { send, out: { write() {} } })
  const mine = sent.filter((r) => r.op === 'handoff' || r.op === 'takeover')
  assert.deepEqual(mine, [{ op: 'handoff', tab: 't3', note: '메모' }, { op: 'handoff', tab: 't3' }, { op: 'takeover', tab: 't3' }])
})

test('mab skill 은 8KB 이하이고 넘기기·되찾기를 적는다', async () => {
  const bin = path.join(import.meta.dirname, '..', 'bin', 'mab.mjs')
  const out = await new Promise((res) => execFile(process.execPath, [bin, 'skill'], { env: { ...process.env, MAB_HOME: '/nonexistent-mab' } }, (e, so) => res(so)))
  assert.ok(Buffer.byteLength(out) <= 8192)
  assert.ok(out.includes('handoff') && out.includes('takeover'))
  const help = await new Promise((res) => execFile(process.execPath, [bin, '--help'], (e, so) => res(so)))
  assert.ok(help.includes('handoff') && help.includes('takeover'))
})
