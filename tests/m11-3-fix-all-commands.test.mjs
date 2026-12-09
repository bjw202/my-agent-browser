// M11-3-fix: 가로채기를 비켜 가는 새 길이 생기지 않게(M10 넣기 한 자리 시험과 같은 결). 엔진이 아는 명령 표(KNOWN_COMMANDS) 전체를 createHandler 로 돌려,
// 엔진에 가는 순간 가로채기가 켜져 있지 않은 명령은 이름 붙인 읽기 목록(CHOOSER_SKIP) 안에 있는 것뿐임을 본다. 목록 자체도 읽기 낱말만 허용한다(click 등을 슬쩍 넣지 못하게).
import assert from 'node:assert/strict'
import test from 'node:test'
import { CHOOSER_SKIP, KNOWN_COMMANDS, createHandler } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49262/${'e'.repeat(64)}`
const READ_ONLY_WORDS = new Set(['get', 'is', 'snapshot', 'screenshot', 'pdf', 'dialog', 'tab', 'frame', 'close', 'console', 'errors', 'requests', 'har', 'doctor', 'skills', 'session'])

function rig() {
  let active = 0
  const engineCalls = [] // { args, active }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, takeReceipt: () => ({}),
    urlOf: () => 'http://127.0.0.1:9/x', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [],
    chooserBegin: async () => { active++; return { mark: 0 } },
    chooserEnd: async () => { active--; return [] },
    chooserWait: async () => null,
    chooserFill: async () => true,
  }
  const engine = { run: async (_id, _ep, args) => (engineCalls.push({ args, active }), { success: true, data: { ok: 1 } }), killDaemon: async () => {} }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), engineCalls }
}

test('읽기 목록은 읽기 낱말만이다(쪽에 닿는 동작 명령을 슬쩍 넣지 못한다)', () => {
  for (const c of CHOOSER_SKIP) assert.ok(READ_ONLY_WORDS.has(c), `${c} 는 읽기 목록에 들어갈 수 없다`)
})

test('명령 표 전체: 엔진에 가는 명령은 읽기 목록 밖이면 모두 가로채기가 켜진 채 간다', async () => {
  let seen = 0
  for (const cmd of KNOWN_COMMANDS) {
    for (const rest of [['#a'], ['#a', 'x'], []]) {
      const { handle, engineCalls } = rig()
      await handle({ op: 'run', tab: 't1', args: [cmd, ...rest], cwd: '/tmp' }).catch(() => null)
      for (const c of engineCalls) {
        seen++
        if (CHOOSER_SKIP.has(c.args[0])) continue
        assert.ok(c.active > 0, `${[cmd, ...rest].join(' ')} → 엔진 ${c.args.join(' ')} 가 가로채기 없이 감`)
      }
    }
  }
  assert.ok(seen > 20, `엔진까지 간 호출이 너무 적다(${seen}) — 시험이 비었다`)
})

test('모르는 새 명령 낱말이 엔진에 가면 켜진 채 간다(닫힌 채 시작)', async () => {
  // 모르는 낱말은 앞 단계에서 거절될 수 있다. 거절되지 않고 엔진에 간다면 켜져 있어야 한다.
  const { handle, engineCalls } = rig()
  await handle({ op: 'run', tab: 't1', args: ['newthing', '#a'], cwd: '/tmp' }).catch(() => null)
  for (const c of engineCalls) assert.ok(c.active > 0 || CHOOSER_SKIP.has(c.args[0]))
})
