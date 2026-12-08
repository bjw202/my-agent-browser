// M7-2: 비밀번호 칸이 있거나 사람 차례인 쪽에서는 쪽 안 스크립트를 엔진에 보내기 전에 거절한다. 앱 없이 가짜 탭·가짜 엔진으로 본다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49231/${'e'.repeat(64)}`
function setup({ count = 0, humanTurn = false, unreadable = false } = {}) {
  const calls = []
  let title = 'before'
  const tabs = {
    get: () => ({}), endpointOf: () => ENDPOINT, dialogOf: () => null, urlOf: () => 'http://x/', list: () => [],
    humanTurnOf: () => humanTurn,
    passwordInfo: async () => (unreadable ? null : { count, values: [], frames: [[]], focused: false }),
  }
  const engine = {
    run: async (id, ep, args) => {
      calls.push(args)
      if (args[0] === 'eval') {
        if (/title="ran"/.test(args[1])) title = 'ran'
        return { success: true, data: { result: /contentDocument/.test(args[1]) ? 'frame text' : 1 } }
      }
      return { success: true, data: {} }
    },
  }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), calls, title: () => title }
}
const run = (s, args) => s.handle({ op: 'run', tab: 't1', args })

test('비밀번호 칸(숨은 칸 포함: 칸 수만 본다)이 있는 쪽: 쪽 안 스크립트 명령은 secret_script, 실행 안 됨', async () => {
  const s = setup({ count: 1 })
  for (const args of [['eval', 'document.title="ran";1'], ['eval', '-b', 'MQ=='], ['eval', '--stdin'], ['wait', '--fn', 'true'], ['webmcp', 'invoke', 'x'], ['get', 'title', '--restore-check-fn', 'true']]) {
    const r = await run(s, args)
    assert.equal(r.code, 'secret_script', args.join(' '))
    assert.equal(r.ok, false)
  }
  assert.deepEqual(s.calls, [])
  assert.equal(s.title(), 'before')
})

test('사람 차례 탭도 거절(비밀번호 칸이 없어도): 실행 안 됨, 제목 그대로', async () => {
  const s = setup({ humanTurn: true })
  const r = await run(s, ['eval', 'document.title="ran";1'])
  assert.equal(r.ok, false)
  assert.ok(['human_turn', 'secret_script'].includes(r.code))
  assert.deepEqual(s.calls, [])
  assert.equal(s.title(), 'before')
})

test('비밀번호 칸 정보를 못 읽으면 실행하지 않고 거절', async () => {
  const s = setup({ unreadable: true })
  assert.equal((await run(s, ['eval', '1'])).code, 'secret_unreadable')
  assert.deepEqual(s.calls, [])
})

test('평상시 쪽(칸 없음, 사람 차례 아님): eval·프레임 안 글 읽기·wait --fn 은 그대로 된다', async () => {
  const s = setup()
  const a = await run(s, ['eval', 'document.title="ran";1'])
  assert.equal(a.ok, true)
  assert.equal(s.title(), 'ran')
  const b = await run(s, ['eval', 'document.querySelector("iframe").contentDocument.body.innerText'])
  assert.equal(b.ok, true)
  assert.equal(JSON.stringify(b.data).includes('frame text'), true)
  assert.equal((await run(s, ['wait', '--fn', 'true'])).ok, true)
})

test('mab js 의 eval 걸음도 같은 판정(앱 쪽 한 길): 같은 run 요청이라 secret_script', async () => {
  // script.mjs 의 p.eval 은 send({op:'run', args:['eval', …]}) 로 이 길을 탄다
  const s = setup({ count: 1 })
  const r = await s.handle({ op: 'run', tab: 't1', args: ['eval', '(document)=>1'] })
  assert.equal(r.code, 'secret_script')
})
