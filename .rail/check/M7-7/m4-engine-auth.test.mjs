// M7-7 must 4: 엔진 자체의 인증 프로필·로그인과 HTTP 자격 증명 기능이 일반 탭에서 엔진으로 전달된다.
// 약속(D-10·D-11): 로그인은 사람이 앱 창에서 한다. 에이전트가 엔진에 자격 증명을 넣거나 엔진이 로그인·상태 불러오기를 하는 길은 엔진에 닿지 않는다.
// 앱 없이 가짜 탭·가짜 엔진. 모든 항목: 가짜 엔진 호출 수 0, 답 ok:false.
//
// 목록과 출처(엔진 0.43.0 `agent-browser --help` 와 명령별 `--help` 를 전부 읽고 고름):
//  · `auth save|login|list|show|delete`   --help "Auth Vault:" 절 / `auth --help` ("Save credentials for a login profile", "Login using saved credentials")
//  · `auth login <이름> --credential-provider <p> [--item <ref>]`  `auth --help` "Login Options"
//  · `set credentials <user> <pass>`      --help "Browser Settings:" 줄: "credentials <user> <pass>" / `set --help`: "Set HTTP authentication for current and future tabs"
//  · `set headers <json>`                 같은 곳: "Set extra HTTP headers" (Authorization 머리)
//  · `--headers <json>`                   --help "Authentication:" 줄: "HTTP headers scoped to URL's origin (e.g., Authorization bearer token)"
//  · `state load <경로>`                  `state --help`: "Load state from file" (쿠키·저장소를 파일에서 심어 엔진 쪽에서 로그인)
//  · `cookies set --curl <파일>`          --help "Storage:" 절: "cookies set --curl <file> (auto-detects JSON/cURL/Cookie-header files)"
//  · `plugin add|run <이름>`              --help "Plugins:" 절: 자격 증명 플러그인(`Trusted config example … capabilities: credential.read`)을 엔진에 더하거나 돌림
// 뺀 것: `auth` 의 --password 글자 자체는 아래 auth save 항목에 합성 글자로 넣었다. 엔진 --proxy 의 user:pass 는 이미 BLOCKED_OPTIONS 로 막혀 있다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'d'.repeat(64)}`
const URL0 = 'http://127.0.0.1:9/x'
const PW = 'SYNTHETIC-engine-pw-93cc'
function setup() {
  const calls = []
  const tabs = { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => URL0, list: () => [], cookieValuesOf: async () => [], allCookieValues: async () => [], takeReceipt: () => ({ popups: [] }) }
  const engine = { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
  return { calls, run: (args) => createHandler({ tabs, engine, settleMs: 0 })({ op: 'run', tab: 't1', args }) }
}

const CASES = [
  ['auth save (--password)', ['auth', 'save', 'm77', '--url', URL0, '--username', 'fake-user', '--password', PW]],
  ['auth save (--password-stdin)', ['auth', 'save', 'm77', '--url', URL0, '--username', 'fake-user', '--password-stdin']],
  ['auth login', ['auth', 'login', 'm77']],
  ['auth login --no-navigate', ['auth', 'login', 'm77', '--no-navigate']],
  ['auth login --credential-provider', ['auth', 'login', 'm77', '--credential-provider', 'vault', '--item', 'x']],
  ['auth list', ['auth', 'list']],
  ['auth show', ['auth', 'show', 'm77']],
  ['auth delete', ['auth', 'delete', 'm77']],
  ['set credentials', ['set', 'credentials', 'fake-user', PW]],
  ['set headers (Authorization)', ['set', 'headers', JSON.stringify({ Authorization: `Bearer ${PW}` })]],
  ['--headers (명령 뒤)', ['open', URL0, '--headers', JSON.stringify({ Authorization: `Bearer ${PW}` })]],
  ['--headers=<json>', ['open', URL0, `--headers=${JSON.stringify({ Authorization: `Bearer ${PW}` })}`]],
  ['state load', ['state', 'load', '/tmp/m77-state.json']],
  ['cookies set --curl', ['cookies', 'set', '--curl', '/tmp/m77-cookies.txt']],
  ['plugin add', ['plugin', 'add', 'm77-plugin']],
  ['plugin run', ['plugin', 'run', 'vault', 'command.run']],
]
for (const [name, args] of CASES) {
  test(`must 4: ${name} 는 엔진에 닿지 않는다`, async () => {
    const s = setup()
    const r = await s.run(args)
    assert.equal(s.calls.length, 0, `엔진이 ${s.calls.length}번 불림: ${JSON.stringify(s.calls[0] ?? null).replace(PW, '<합성>')}`)
    assert.equal(r.ok, false)
  })
}

test('대조(지금도 맞음): 평범한 읽기·동작은 엔진에 닿는다', async () => {
  const s = setup()
  assert.equal((await s.run(['get', 'title'])).ok, true)
  assert.equal((await s.run(['set', 'viewport', '800', '600'])).ok, true)
  assert.equal(s.calls.length, 2)
})
