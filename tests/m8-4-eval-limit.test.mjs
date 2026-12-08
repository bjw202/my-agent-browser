// M8-4 (가~라): 쪽 코드(eval·wait --fn) 안전 시간. 앱 없이 가짜 탭·가짜 엔진으로 본다.
// 정답은 기획서 S10·차이표 G22: 정한 시간 뒤 끊고 늦게 일어날 수 있음 표시(late)와 실패 답, 곧바로 다음 eval 이 엔진으로 가 성공, 거절 순서는 엔진 전 거절이 먼저.
// 비밀 글자는 이 파일 안의 합성 글자.
import assert from 'node:assert/strict'
import test from 'node:test'
import { EVAL_DEFAULT_LIMIT_MS, createHandler, engineArgsOf, evalLimitMs } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49241/${'e'.repeat(64)}`
const PW = 'FAKE-pw-m8-4-0000'

// hangEval: 끝나지 않는 eval. terminate 가 불리면 hangEval 이 풀리는 모양(막힌 고리)인지 안 풀리는 약속인지는 releaseOnTerminate 로.
function fake({ strict = false, humanTurn = false, releaseOnTerminate = true, evalSetsField = null, pwCount = 0 } = {}) {
  const st = { engineCalls: [], terminates: 0, kills: 0, restored: null, field: pwCount ? PW : null, release: null }
  const tabs = {
    get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], urlOf: () => 'http://127.0.0.1:9/a', dialogOf: () => null,
    strictOf: () => strict,
    humanTurnOf: () => (humanTurn ? { reason: 'login' } : null),
    passwordInfo: async () => ({ count: st.field ? 1 : 0, values: st.field ? [st.field] : [], frames: [st.field ? [st.field] : []], focused: false }),
    restorePasswords: async (_id, frames) => { st.restored = frames; st.field = frames[0][0] ?? null },
    terminateScript: async () => { st.terminates++; if (releaseOnTerminate) st.release?.(); return true },
  }
  const engine = {
    run: (_id, _ep, args) => {
      st.engineCalls.push(args)
      if (args[0] === 'eval' && String(args[1]).includes('hang')) {
        if (evalSetsField) st.field = evalSetsField
        return new Promise((res) => (st.release = () => res({ success: false, data: null, error: 'Execution was terminated' })))
      }
      return Promise.resolve({ success: true, data: { result: 2 } })
    },
    killDaemon: async () => { st.kills++; st.release?.(); return true },
  }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), st }
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })

test('한도 계산: eval 기본 10초·--timeout 은 그 값(60초 상한), wait --fn 기본 30초, 그 밖 명령은 한도 없음', () => {
  assert.equal(EVAL_DEFAULT_LIMIT_MS, 10_000)
  assert.equal(evalLimitMs(['eval', '1+1']), 10_000)
  assert.equal(evalLimitMs(['eval', '1+1', '--timeout', '2000']), 2000)
  assert.equal(evalLimitMs(['eval', '1+1', '--timeout', '999999']), 60_000)
  assert.equal(evalLimitMs(['wait', '--fn', 'x']), 30_000)
  assert.equal(evalLimitMs(['wait', '--fn', 'x', '--timeout', '5000']), 6500)
  assert.equal(evalLimitMs(['wait', '--fn', 'x', '--timeout', '999999']), 60_000)
  assert.equal(evalLimitMs(['get', 'title']), null)
  assert.equal(evalLimitMs(['wait', '#a', '--timeout', '800']), null)
  assert.deepEqual(engineArgsOf(['eval', 'x', '--timeout', '2000']), ['eval', 'x'])
  assert.deepEqual(engineArgsOf(['wait', '--fn', 'x', '--timeout', '2000']), ['wait', '--fn', 'x', '--timeout', '2000'])
})

test('(가) 끝나지 않는 eval: 한도 + 0.5초 안에 eval_timeout·late 한 줄 실패 답, 끊기 함수가 불림', async () => {
  const { handle, st } = fake()
  const t0 = Date.now()
  const r = await run(handle, ['eval', 'hang()', '--timeout', '800'])
  const ms = Date.now() - t0
  assert.ok(ms >= 750 && ms <= 1300, `${ms}ms`)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'eval_timeout')
  assert.equal(r.late, true)
  assert.ok(/끝나지 않아 끊었습니다/.test(r.error) && /늦게 일어날 수 있습니다/.test(r.error) && !r.error.includes('\n'), r.error)
  assert.equal(st.terminates, 1)
  // 엔진에는 --timeout 이 코드 글자로 가지 않는다
  assert.deepEqual(st.engineCalls[0], ['eval', 'hang()'])
})

test('(가) 안 풀리는 약속: 끊어도 엔진 줄이 안 풀리면 그 탭 데몬을 끝낸다', async () => {
  const { handle, st } = fake({ releaseOnTerminate: false })
  const r = await run(handle, ['eval', 'hang()', '--timeout', '500'])
  assert.equal(r.code, 'eval_timeout')
  assert.equal(r.late, true)
  assert.equal(st.terminates, 1)
  assert.equal(st.kills, 1)
})

test('(나) 곧바로 다음 eval 이 엔진으로 가 성공한다', async () => {
  const { handle, st } = fake()
  await run(handle, ['eval', 'hang()', '--timeout', '500'])
  const t0 = Date.now()
  const r = await run(handle, ['eval', '1+1'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.ok(Date.now() - t0 < 500)
  assert.deepEqual(st.engineCalls.at(-1), ['eval', '1+1'])
})

test('한도 안에 끝나는 eval 은 그대로 성공(끊기 함수 안 불림)', async () => {
  const { handle, st } = fake()
  const r = await run(handle, ['eval', '1+1', '--timeout', '800'])
  assert.equal(r.ok, true)
  assert.equal(st.terminates, 0)
})

test('(다) 끊긴 eval 이 비밀번호 칸을 만들어 값을 넣어 두었으면 앞 값으로 되돌리고 secret_input', async () => {
  const { handle, st } = fake({ evalSetsField: 'AGENT-WROTE-8484' })
  const r = await run(handle, ['eval', 'hang()', '--timeout', '500'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'secret_input')
  assert.equal(st.engineCalls.length, 1) // eval 자체는 갔다
  assert.equal(st.terminates, 1)
  assert.deepEqual(st.restored, [[]]) // 앞(칸 없음) 상태로
  assert.equal(st.field, null)
  assert.equal(JSON.stringify(r).includes('AGENT-WROTE-8484'), false)
})

test('(라) 로그인한 탭·비밀번호 칸 쪽·사람 차례의 eval 은 엔진 전 거절(엔진 0회, 끊기 0회)', async () => {
  for (const [name, opts, code] of [['로그인한 탭', { strict: true }, 'strict_tab'], ['사람 차례', { humanTurn: true }, 'human_turn'], ['비밀번호 칸 쪽', { pwCount: 1 }, 'secret_script']]) {
    const { handle, st } = fake(opts)
    const r = await run(handle, ['eval', 'hang()', '--timeout', '500'])
    assert.equal(r.ok, false, name)
    assert.equal(r.code, code, name)
    assert.notEqual(r.code, 'eval_timeout')
    assert.deepEqual(st.engineCalls.filter((a) => a[0] === 'eval'), [], name)
    assert.equal(st.terminates, 0, name)
  }
})

test('wait --fn 도 한도(--timeout + 1.5초)를 넘기면 같은 꼴로 끊는다', async () => {
  const { st } = fake()
  const h2 = createHandler({
    tabs: { get: () => ({}), endpointOf: () => ENDPOINT, list: () => [], urlOf: () => 'http://127.0.0.1:9/a', dialogOf: () => null, terminateScript: async () => { st.terminates++; st.release?.(); return true },
      passwordInfo: async () => ({ count: 0, values: [], frames: [[]], focused: false }) },
    engine: { run: (_i, _e, args) => { st.engineCalls.push(args); return new Promise((res) => (st.release = () => res({ success: false, data: null, error: 'x' }))) }, killDaemon: async () => true },
    settleMs: 0,
  })
  const t0 = Date.now()
  const r = await h2({ op: 'run', tab: 't1', args: ['wait', '--fn', 'window.never', '--timeout', '300'] })
  const ms = Date.now() - t0
  assert.ok(ms >= 1700 && ms <= 2500, `${ms}ms`)
  assert.equal(r.code, 'eval_timeout')
  assert.equal(r.late, true)
})
