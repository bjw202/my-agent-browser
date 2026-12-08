// M4-5: M4-4 리뷰 must 1~6 재현. 앱 없이 가짜 탭·가짜 엔진으로 commands·CLI 의 약속만 본다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createHandler } from '../src/main/commands.mjs'
import { parseArgs } from '../src/cli/mab.mjs'

const ENDPOINT = `ws://127.0.0.1:49230/${'d'.repeat(64)}`
const PW = 'FAKE-pw-m4-5-0000' // 시험 전용 가짜 글자
const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mab.mjs')

function setup({ title = 't', fieldValue = PW, testMode = false, evalWrites = null } = {}) {
  const engineCalls = []
  let field = fieldValue
  const tabs = {
    get: () => ({}), endpointOf: () => ENDPOINT, dialogOf: () => null, urlOf: () => 'http://x/',
    list: () => [{ id: 't1', title }],
    passwordInfo: async () => ({ count: 1, values: field ? [field] : [], frames: [[field]], focused: false }),
    restorePasswords: async (id, frames) => { field = frames[0][0] },
  }
  const engine = {
    run: async (id, ep, args) => {
      engineCalls.push(args)
      if (args[0] === 'get' && args[1] === 'attr') return { success: true, data: { value: 'password' } }
      if (args[0] === 'eval' && evalWrites !== null) field = evalWrites
      return { success: true, data: {} }
    },
  }
  return { handle: createHandler({ tabs, engine, settleMs: 0, testMode }), engineCalls, field: () => field }
}
const run = (h, args, extra = {}) => h({ op: 'run', tab: 't1', args, ...extra })
const real = (c) => c.filter((a) => !(a[0] === 'get' && a[1] === 'attr'))

test('must 1: 엔진 공통 옵션을 끼워도 쿠키 전체 지우기·비밀번호 칸 fill·get value 는 거절', async () => {
  const s = setup()
  for (const args of [['cookies', '--json', 'clear'], ['storage', 'local', '--json', 'clear'], ['fill', '--json', '#pw', 'x'], ['get', '--json', 'value', '#pw'], ['get', 'value', '--json', '#pw'], ['fill', '#pw', '--json', 'x'], ['cookies', '--foo', 'clear']]) {
    const r = await run(s.handle, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.ok(['usage', 'secret_input'].includes(r.code), `${args.join(' ')} → ${r.code}`)
  }
  assert.deepEqual(real(s.engineCalls), [])
})

test('must 2: eval 이 비밀번호 칸 값을 바꾸면 앞 값으로 되돌리고 거절한다', async () => {
  const s = setup({ evalWrites: 'AGENT-WROTE-9999' })
  const r = await run(s.handle, ['eval', "document.querySelector('#pw').value='x'"])
  assert.equal(r.ok, false)
  // M7-2: 비밀번호 칸이 있는 쪽의 eval 은 실행 전에 거절한다(조정자 허락 2026-12-08, 실행 뒤 되돌림 → 실행 전 거절)
  assert.equal(r.code, 'secret_script')
  assert.equal(s.field(), PW)
  // 값을 바꾸지 않는 eval 도 비밀번호 칸이 있는 쪽이면 거절(칸 없는 쪽의 eval 은 tests/m7-2-script-guard.test.mjs 가 본다)
  const ok = setup()
  const r2 = await run(ok.handle, ['eval', 'document.title'])
  assert.equal(r2.ok, false)
  assert.equal(r2.code, 'secret_script')
})

test('must 3: 탭 제목에 든 비밀번호는 tab-list 에서 가려진다', async () => {
  const s = setup({ title: `로그인 ${PW}` })
  const r = await s.handle({ op: 'tab-list' })
  assert.equal(JSON.stringify(r).includes(PW), false)
  assert.ok(JSON.stringify(r).includes('<비밀번호 가림>'))
})

test('must 4: 시험 모드가 아니면 도우미 표지 요청은 무엇이든 거절', async () => {
  const s = setup({ testMode: false })
  for (const args of [['fill', 'input[name=username]', 'kim'], ['fill', '#pw', PW]]) {
    const r = await run(s.handle, args, { helper: true })
    assert.equal(r.ok, false)
    assert.ok(!/도우미|helper/.test(JSON.stringify(r)))
  }
  assert.deepEqual(s.engineCalls, [])
})

test('must 5: 파일 인자 없는 upload 는 앱과 CLI 둘 다 쓰는 법(종료 코드 2 꼴)', async () => {
  const s = setup()
  const r = await run(s.handle, ['upload', '#up'])
  assert.deepEqual([r.ok, r.code], [false, 'usage'])
  assert.deepEqual(s.engineCalls, [])
  assert.ok(parseArgs(['--tab', 't1', 'upload', '#up']).error)
})

test('must 6: while 3초 스크립트가 1초 한도에 2초 안 종료 코드 1', async () => {
  const t = Date.now()
  const code = await new Promise((res) => {
    const c = spawn(process.execPath, [BIN, 'js', '--timeout-ms', '1000', '-e', 'const end=Date.now()+3000; while(Date.now()<end) {}'], { env: { ...process.env, MAB_HOME: '/nonexistent-mab' } })
    c.on('close', res)
  })
  assert.equal(code, 1)
  assert.ok(Date.now() - t < 2000)
})
