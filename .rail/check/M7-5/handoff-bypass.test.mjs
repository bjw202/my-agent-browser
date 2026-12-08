// M7-5 확인: handoff 중에 기본 인증 요구가 오면 사람 차례 까닭이 handoff 로 남아 takeover 가 비껴간다
import assert from 'node:assert/strict'
import test from 'node:test'
import { HumanTurns, createHandler } from '../../../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49250/${'e'.repeat(64)}`
function fake() {
  const state = { auth: null }
  const human = new HumanTurns({ count: async () => 0, urlOf: () => 'http://127.0.0.1:1/w' })
  const tabs = {
    get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:1/w', takeReceipt: () => ({}),
    list: () => [], passwordInfo: async () => ({ count: 0, values: [], focused: false }),
    humanTurnOf: (id) => human.turnOf(id), waitHuman: (id, ms) => human.wait(id, ms), humanDone: (id, o) => human.done(id, o),
    humanHandoff: (id, note) => human.open(id, 'handoff', 'x', note), humanTakeover: (id) => human.takeover(id),
    basicAuthOf: () => state.auth,
  }
  return { handle: createHandler({ tabs, engine: { run: async () => ({ success: true, data: {} }) }, settleMs: 0 }), human, state }
}

test('handoff 중 기본 인증이 오면 takeover 는 거절돼야 한다(사람이 넣어야 함)', async () => {
  const f = fake()
  await f.handle({ op: 'handoff', tab: 't1', note: '메모' })
  // tabs.mjs #holdBasicAuth 가 하는 일: human.open('basicAuth') (이미 열려 있어 false) 뒤 note 를 지움
  assert.equal(f.human.open('t1', 'basicAuth', 'x'), false)
  f.state.auth = { origin: 'http://127.0.0.1:1', realm: 'r' }
  const r = await f.handle({ op: 'takeover', tab: 't1' })
  assert.equal(r.ok, false, '기본 인증을 기다리는 탭을 takeover 가 풀어 버렸다(사람 차례·띠가 사라지고 wait-human 은 waited:false)')
})
