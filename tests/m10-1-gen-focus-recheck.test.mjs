// M10-1-gen: 초점에 글자를 넣는 명령(keyboard type·inserttext, 글자 press, clipboard paste)의 대상 확인은 엔진에 보내기 직전 한 자리(frames.mjs rawRun)에서 늘 다시 한다(D-10·D-19).
// 가짜 탭: 명령 앞 확인(commands)에서는 초점이 일반 칸(focused:false)이고, 엔진 직전 확인에서는 비밀번호 칸(focused:true)이 된 경우(앞 일이 길어 그 사이 칸이 적재된 꼴).
// 기대: 엔진 입력 0번, secret_input. 못 읽으면(passwordInfo 가 null) 같은 거절. 대조: 끝까지 일반 칸이면 보낸다. 글자는 합성 값만.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49230/${'e'.repeat(64)}`
const SYNTH = 'SYNTHETICPW0101'
const mkTabs = (infoAt) => {
  let n = 0
  return { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', sawPasswordOf: () => false, passwordInfo: async () => infoAt(++n) }
}
const mkEngine = () => {
  const calls = []
  return { calls, run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
}
const run = (tabs, engine, args) => createHandler({ tabs, engine, settleMs: 0 })({ op: 'run', tab: 't1', args })
const CMDS = [['keyboard', 'type', SYNTH], ['keyboard', 'inserttext', SYNTH], ['press', 'k'], ['clipboard', 'paste']]
const plain = { count: 0, values: [], focused: false }
// 엔진에 명령이 나가기 전까지 정보 읽기가 몇 번이었는지 먼저 잰다(전부 일반 칸). 그 마지막 읽기가 엔진 직전 확인(rawRun)이다: 그때만 값을 바꾸고 앞 확인들은 일반 칸으로 지나가게 한다.
const readsOf = async (args) => {
  let n = 0
  let beforeEngine = null
  const engine = { calls: [], run: async (id, ep, a) => (beforeEngine ??= n, engine.calls.push(a), { success: true, data: {} }) }
  const r = await run(mkTabs(() => (n++, plain)), engine, args)
  assert.equal(r.ok, true, JSON.stringify(r))
  return { total: n, last: beforeEngine }
}

test('앞 확인 때는 일반 칸이었다가 엔진 직전(마지막 읽기)에 초점이 비밀번호 칸이면 secret_input, 엔진 0번', async () => {
  for (const args of CMDS) {
    const { last } = await readsOf(args)
    const engine = mkEngine()
    const r = await run(mkTabs((n) => (n === last ? { count: 1, values: [], focused: true } : plain)), engine, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'secret_input', `${args.join(' ')}: ${JSON.stringify(r).slice(0, 160)}`)
    assert.equal(engine.calls.length, 0, args.join(' '))
  }
})
test('엔진 직전(마지막 읽기)에 비밀번호 칸 정보를 못 읽으면(null) 거절, 엔진 0번', async () => {
  for (const args of CMDS) {
    const { last } = await readsOf(args)
    const engine = mkEngine()
    const r = await run(mkTabs((n) => (n === last ? null : plain)), engine, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(engine.calls.length, 0, args.join(' '))
  }
})
test('대조: 끝까지 일반 칸이면 보낸다', async () => {
  for (const args of CMDS) {
    const engine = mkEngine()
    const r = await run(mkTabs(() => plain), engine, args)
    assert.equal(r.ok, true, JSON.stringify(r))
    assert.equal(engine.calls.length, 1, args.join(' '))
  }
})
test('글자를 넣지 않는 키(press Enter)는 엔진 직전 읽기를 더하지 않는다(글자 키 press k 보다 1번 적다)', async () => {
  assert.equal((await readsOf(['press', 'k'])).last - (await readsOf(['press', 'Enter'])).last, 1)
})
