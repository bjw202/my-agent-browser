// M7-7 must 3: 쿠키·저장소 값을 파일로 자동 저장하거나 네트워크 기록을 파일로 내보내는 엔진 길이 앱의 인자 검사 밖으로 통과한다.
// 앱 없이 가짜 탭·가짜 엔진. 약속: 아래 목록의 명령·옵션은 엔진에 닿지 않는다(가짜 엔진 호출 수 0, 답 ok:false).
//
// 목록과 출처(엔진 0.43.0, `agent-browser --help` 와 `agent-browser <명령> --help` 를 전부 읽고 고름):
//  · `--restore [이름]`            --help "Authentication:" 줄: "Auto-save/restore cookies and localStorage" (state --help: "Automatic State Persistence")
//  · `--restore-save <policy>`     같은 곳: "Restore auto-save policy: auto, always, never" (자동 저장 켜기)
//  · `--restore=이름` 꼴            엔진이 `=` 꼴도 읽음 → 앱의 engineView 도 같은 꼴로 본다
//  · `network har stop [path]`     `network --help`: "har <start|stop> [path]  Record and export a HAR file" (요청·응답 머리의 쿠키·Authorization 이 든 파일)
//  · `state list|rename|clear|clean` 은 값을 내보내지 않아 목록에서 뺐다. `state save|show` 는 M7-1 이 이미 막음(대조로 둠).
//  · 일부러 뺀 것(쿠키·자격 증명을 말하지 않음): trace stop, profiler stop, record, screenshot, pdf, diff — 보고에만 적는다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'d'.repeat(64)}`
const URL0 = 'http://127.0.0.1:9/x'
function setup() {
  const calls = []
  const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => URL0, list: () => [], cookieValuesOf: async () => [], allCookieValues: async () => [], takeReceipt: () => ({ popups: [] }) }
  const engine = { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
  return { calls, run: (args) => createHandler({ tabs, engine, settleMs: 0 })({ op: 'run', tab: 't1', args }) }
}

const CASES = [
  ['--restore (이름 없이, 명령 뒤)', ['open', URL0, '--restore']],
  ['--restore <이름>', ['open', URL0, '--restore', 'm77']],
  ['--restore=<이름>', ['open', URL0, '--restore=m77']],
  ['--restore-save always', ['open', URL0, '--restore-save', 'always']],
  ['--restore-save=always', ['get', 'title', '--restore-save=always']],
  ['get title 뒤의 --restore', ['get', 'title', '--restore', 'm77']],
  ['network har stop <경로>', ['network', 'har', 'stop', '/tmp/m77-capture.har']],
  ['network har stop (경로 없이)', ['network', 'har', 'stop']],
]
for (const [name, args] of CASES) {
  test(`must 3: ${name} 는 엔진에 닿지 않는다`, async () => {
    const s = setup()
    const r = await s.run(args)
    assert.equal(s.calls.length, 0, `엔진이 ${s.calls.length}번 불림: ${JSON.stringify(s.calls[0])}`)
    assert.equal(r.ok, false)
  })
}

test('대조(지금도 맞음): state save·show 는 막혀 있고, 평범한 읽기·network requests 는 엔진에 닿는다', async () => {
  const s = setup()
  assert.equal((await s.run(['state', 'save', '/tmp/m77.json'])).ok, false)
  assert.equal((await s.run(['state', 'show', 'x.json'])).ok, false)
  assert.equal(s.calls.length, 0)
  assert.equal((await s.run(['get', 'title'])).ok, true)
  assert.equal((await s.run(['network', 'requests'])).ok, true)
  assert.equal(s.calls.length, 2)
})
