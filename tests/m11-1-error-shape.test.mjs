// M11-1 (G47): 실패 답에는 늘 code 가 있고(상태 필드: url·committed·stopped·dialog·reason), mab 명령줄은 실패 줄 끝에 `[code 상태…]` 를 덧붙이며,
// 잘못된 인자에는 같은 줄에 '쓰는 법: mab …' 이 붙는다. 앱 없이 진짜 핸들러·진짜 소켓 서버·진짜 mab 명령줄을 가짜 탭·가짜 엔진에 이어 본다.
// 값은 모두 이 파일 안의 합성 글자(비밀번호·쿠키·표·다리 토큰).
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { SKILL } from '../src/cli/skill.mjs'
import { argShapeError, createHandler, engineView, errorTail } from '../src/main/commands.mjs'
import { main } from '../src/cli/mab.mjs'
import { startServer } from '../src/main/server.mjs'

const MAB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mab.mjs')
const TOKEN = 'c'.repeat(64)
const ENDPOINT = `ws://127.0.0.1:49261/${TOKEN}`
const PW = 'Zq9-synthetic-PW-4471'
const COOKIE = 'sess-synthetic-cookie-8f3a2b9c1d'
const TICKET = 'ticket=' + 'ab12'.repeat(8)

function fake({ tabs: over = {}, engine: engOver, ...opts } = {}) {
  const calls = []
  const st = { url: 'http://127.0.0.1:9/fast', loading: true }
  const tabs = {
    get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, takeReceipt: () => ({}),
    urlOf: () => st.url, isLoading: () => st.loading, commitCountOf: () => 0, stopLoading: () => ((st.loading = false), true),
    cookieValuesOf: async () => [], allCookieValues: async () => [], ...over,
  }
  const engine = engOver ?? { run: (id, ep, args) => (calls.push(args), args[0] === 'open' && args.includes('--timeout') ? new Promise((r) => setTimeout(() => r({ success: false, error: 'late' }), 1500)) : Promise.resolve({ success: true, data: { title: 'T' } })) } // 시간 한도 붙은 open 은 끝나지 않는다(멈춘 이동 흉내: 한도보다 늦게 돌아옴)
  return { handle: createHandler({ tabs, engine, settleMs: 0, ...opts }), calls, st }
}
const run = (handle, args, tab = 't1') => handle({ op: 'run', tab, args })

// 명령줄 본체(main)를 이 프로세스 안에서 진짜 소켓 서버에 이어 돌린다(프로세스를 수십 개 띄워 다른 시험을 느리게 하지 않게). 진짜 bin/mab.mjs 는 아래 bin 시험 둘이 따로 본다.
async function cli(handle, argv) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm111-'))
  const srv = await startServer(handle, { socketPath: path.join(home, 'mab.sock') })
  const was = process.env.MAB_HOME
  process.env.MAB_HOME = home
  const chunks = { out: '', err: '' }
  try {
    const code = await main(argv, { out: { write: (x) => (chunks.out += x) }, err: { write: (x) => (chunks.err += x) } })
    return { code, stdout: chunks.out, stderr: chunks.err }
  } finally {
    if (was === undefined) delete process.env.MAB_HOME
    else process.env.MAB_HOME = was
    srv.close()
    fs.rmSync(home, { recursive: true, force: true })
  }
}
async function bin(handle, argv) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm111-'))
  const srv = await startServer(handle, { socketPath: path.join(home, 'mab.sock') })
  try {
    return await new Promise((res) => execFile(process.execPath, [MAB, ...argv], { env: { ...process.env, MAB_HOME: home } }, (e, stdout, stderr) => res({ code: e?.code ?? 0, stdout, stderr })))
  } finally {
    srv.close()
    fs.rmSync(home, { recursive: true, force: true })
  }
}

// 대표 여덟 실패를 만드는 장면
const SCENES = {
  nav_timeout: { make: () => fake(), args: ['open', 'http://127.0.0.1:9/slow', '--timeout', '600'], exit: 1 },
  dialog_open: { make: () => fake({ tabs: { dialogOf: () => ({ type: 'confirm', message: '지울까요?' }) } }), args: ['get', 'title'], exit: 1 },
  human_turn: { make: () => fake({ tabs: { humanTurnOf: () => ({ reason: 'handoff' }) } }), args: ['click', '#a'], exit: 1 },
  strict_tab: { make: () => fake({ tabs: { strictOf: () => true } }), args: ['eval', '1'], exit: 1 },
  secret_input: { make: () => fake({ tabs: { passwordInfo: async () => ({ count: 1, values: [PW], focused: false }) } }), args: ['find', 'label', 'x', 'fill', 'y'], exit: 1 },
  usage: { make: () => fake(), args: ['click'], exit: 2 },
  command_timeout: { make: () => fake({ commandBudgetMs: 200, engine: { run: () => new Promise(() => {}) } }), args: ['get', 'title'], exit: 1 },
}

for (const [code, sc] of Object.entries(SCENES)) {
  test(`소켓 답: ${code} 실패에 code`, async () => {
    const { handle } = sc.make()
    const r = await run(handle, sc.args)
    assert.equal(r.ok, false)
    assert.equal(r.code, code)
    if (code === 'nav_timeout') {
      assert.equal(typeof r.url, 'string')
      assert.equal(typeof r.committed, 'boolean')
      assert.equal(typeof r.stopped, 'boolean')
    }
    if (code === 'dialog_open') assert.equal(r.dialog.type, 'confirm')
    if (code === 'human_turn') assert.equal(r.reason, 'handoff')
  })
  test(`명령줄: ${code} 실패 줄 끝에 [code …] 한 줄, 종료 코드 ${sc.exit}`, async () => {
    const { handle } = sc.make()
    const r = await (code === 'dialog_open' ? bin : cli)(handle, ['--tab', 't1', ...sc.args])
    assert.equal(r.code, sc.exit)
    assert.equal(r.stdout, '')
    assert.equal(r.stderr.split('\n').length, 2, '한 줄만')
    assert.match(r.stderr, new RegExp(`\\[${code}[ \\]]`))
    assert.match(r.stderr.trimEnd(), /\]$/, '덧붙임은 줄 끝')
    if (code === 'nav_timeout') assert.match(r.stderr, /\[nav_timeout url=http:\/\/127\.0\.0\.1:9\/fast committed=false stopped=true\]/)
    if (code === 'dialog_open') assert.match(r.stderr, /대화 상자가 떠 있습니다.*\[dialog_open dialog=confirm\]/)
  })
}

test('need_tab: 소켓 답에 code, 명령줄은 앱에 닿기 전에 종료 코드 2 와 [need_tab]', async () => {
  const { handle, calls } = fake()
  const r = await run(handle, ['get', 'title'], '')
  assert.deepEqual([r.ok, r.code], [false, 'need_tab'])
  const c = await bin(handle, ['get', 'title'])
  assert.equal(c.code, 2)
  assert.match(c.stderr, /^mab: 어느 탭인지 .* \[need_tab\]\n$/)
  assert.equal(calls.length, 0)
})

test('종료 코드: 성공 0, 앱 꺼짐 3 (덧붙인 code 가 종료 코드를 바꾸지 않는다)', async () => {
  const { handle } = fake()
  const ok = await bin(handle, ['--tab', 't1', 'get', 'title'])
  assert.equal(ok.code, 0)
  assert.equal(ok.stderr, '')
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm111-'))
  const down = await new Promise((res) => execFile(process.execPath, [MAB, '--tab', 't1', 'get', 'title'], { env: { ...process.env, MAB_HOME: home } }, (e, so, se) => res({ code: e?.code ?? 0, stderr: se })))
  fs.rmSync(home, { recursive: true, force: true })
  assert.equal(down.code, 3)
  assert.match(down.stderr, /\[app_down\]/)
})

test('code 가 없던 길은 채운다: 엔진이 글만 주면 engine_error, 닫힌 탭은 no_tab, 대화 상자 없음은 no_dialog', async () => {
  const { handle } = fake({ engine: { run: async () => ({ success: false, error: 'Element not found: #x' }) } })
  const r = await run(handle, ['get', 'title'])
  assert.deepEqual([r.ok, r.code, r.error], [false, 'engine_error', 'Element not found: #x'])
  assert.equal((await run(handle, ['get', 'title'], 't9')).code, 'no_tab')
  const d = fake()
  const nd = await run(d.handle, ['dialog', 'accept'])
  assert.equal(nd.code, 'no_dialog')
})

test('errorTail: 상태는 있는 것만, 한 줄로, 길면 자름', () => {
  assert.equal(errorTail({ code: 'x' }), '[x]')
  assert.equal(errorTail({}), '[engine_error]')
  assert.equal(errorTail({ code: 'nav_timeout', url: 'http://a/b c\nd', committed: true, stopped: false, receipt: { a: 1 } }), '[nav_timeout url=http://a/b c d committed=true stopped=false]')
  assert.ok(errorTail({ code: 'x', url: 'u'.repeat(900) }).length < 260)
})

// 잘못된 인자 다섯 꼴: 바른 꼴 한 줄이 같은 줄에
const WRONG = [
  { argv: ['--tab', 't1', 'click'], want: /쓰는 법: mab --tab t1 click <선택자\|@ref>/ },
  { argv: ['--tab', 't1', 'fill', '#a'], want: /쓰는 법: mab --tab t1 fill <선택자\|@ref> <글>/ },
  { argv: ['--tab', 't1', 'open'], want: /쓰는 법: mab --tab t1 open <주소>/ },
  { argv: ['--tab', 't1', 'dialog', 'bogus'], want: /쓰는 법: mab --tab t1 dialog accept/ },
  { argv: ['--tab', 't1', 'wait'], want: /쓰는 법: mab --tab t1 wait / },
  { argv: ['--tab', 't1', 'select', '#s'], want: /쓰는 법: mab --tab t1 select / },
  { argv: ['--tab', 't1', '--bogus', 'get', 'title'], want: /쓰는 법: mab --tab <id> <명령>/ },
  { argv: ['--tab', 't1', 'open', 'http://x', '--timeout', 'abc'], want: /--timeout 값이 숫자가 아닙니다.*쓰는 법: --timeout/ },
  { argv: ['--tab', 't1', 'wait-human', '--bogus'], want: /쓰는 법: mab --tab <id> wait-human/ },
  { argv: ['--tab', 't1', 'takeover', 'x'], want: /쓰는 법: mab --tab <id> takeover/ },
  { argv: ['--tab', 't1', 'open', 'http://x', '--timeout', '0'], want: /쓰는 법: --timeout <1 이상의 밀리초>/ },
]
for (const w of WRONG) {
  test(`잘못된 인자 ${w.argv.slice(2).join(' ')}: 종료 코드 2, 같은 줄에 바른 꼴과 [usage]`, async () => {
    const { handle, calls } = fake()
    const r = await cli(handle, w.argv)
    assert.equal(r.code, 2)
    assert.equal(r.stderr.split('\n').length, 2)
    assert.match(r.stderr, w.want)
    assert.match(r.stderr.trimEnd(), /\[usage\]$/)
    assert.equal(calls.length, 0, '엔진에 가지 않았다')
  })
}

test('인자가 맞으면 바른 꼴 거절이 없다 (click·fill 빈 글·select·wait ms·open)', async () => {
  const { handle, calls, st } = fake()
  st.loading = false
  for (const a of [['click', '#a'], ['fill', '#a', ''], ['select', '#s', 'v'], ['wait', '500'], ['open', 'http://127.0.0.1:9/']]) {
    const r = await run(handle, a)
    assert.notEqual(r.code, 'usage', a.join(' '))
  }
  assert.ok(calls.length >= 4)
})

// ── 관문: 덧붙인 상태 글에서도 비밀번호·쿠키·표·다리 토큰이 새지 않는다 (로그인한 탭·사람 차례 탭 포함) ──
const LEAKS = [PW, COOKIE, TICKET, TOKEN]
const clean = (s, why) => { for (const v of LEAKS) assert.ok(!String(s).includes(v), `${why}: ${v.slice(0, 8)}… 가 샜다`) }

test('관문: 멈춘 이동의 주소(표 값·다리 토큰)가 소켓 답과 명령줄 줄에서 가려진다', async () => {
  const { handle, st } = fake({ tabs: { cookieValuesOf: async () => [COOKIE] } })
  st.url = `http://127.0.0.1:9/p?${TICKET}&c=${COOKIE}&t=${TOKEN}`
  const r = await run(handle, ['open', 'http://127.0.0.1:9/slow', '--timeout', '600'])
  assert.equal(r.code, 'nav_timeout')
  clean(JSON.stringify(r), '소켓 답')
  st.loading = true // 멈추기가 적재 표시를 껐으니 다시 켠다
  const c = await cli(handle, ['--tab', 't1', 'open', 'http://127.0.0.1:9/slow', '--timeout', '600'])
  assert.equal(c.code, 1)
  clean(c.stderr, '명령줄')
  assert.match(c.stderr, /\[nav_timeout url=/)
})

test('관문: 로그인한 탭(strict)·비밀번호 칸 탭의 거절 줄과 상태 필드에 비밀번호·쿠키가 없다', async () => {
  const tabs = { strictOf: () => true, cookieValuesOf: async () => [COOKIE], passwordInfo: async () => ({ count: 1, values: [PW], focused: false }), urlOf: () => `http://127.0.0.1:9/p?x=${PW}&y=${COOKIE}` }
  const { handle, st } = fake({ tabs })
  for (const args of [['eval', `document.cookie + "${PW}"`], ['find', 'label', 'x', 'fill', PW], ['get', 'cookies'], ['open', `http://127.0.0.1:9/?${PW}`, '--timeout', '600']]) {
    st.loading = true
    const r = await run(handle, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.ok(typeof r.code === 'string' && r.code)
    clean(JSON.stringify(r), `소켓 답(${args[0]})`)
    st.loading = true
    const c = await cli(handle, ['--tab', 't1', ...args])
    clean(c.stderr, `명령줄(${args[0]})`)
    assert.equal(c.stderr.split('\n').length, 2)
  }
})

test('관문: 대화 상자 글(dialog 필드)·사람 차례 까닭(reason)이 비밀번호·쿠키를 가린 채 나간다', async () => {
  const dlg = fake({ tabs: { list: () => [{ id: 't1' }], lastSecretsOf: () => [PW], cookieValuesOf: async () => [COOKIE], passwordInfo: async () => ({ count: 1, values: [PW], focused: false }), dialogOf: () => ({ type: 'alert', message: `비번 ${PW} 쿠키 ${COOKIE} ` + 'z'.repeat(300) }) } })
  const r = await run(dlg.handle, ['get', 'title'])
  assert.equal(r.code, 'dialog_open')
  assert.equal(r.dialog.type, 'alert')
  assert.ok(String(r.dialog.message).length < 140, '길면 자른다')
  clean(JSON.stringify(r), '소켓 답')
  const c = await cli(dlg.handle, ['--tab', 't1', 'get', 'title'])
  clean(c.stderr, '명령줄')
  assert.match(c.stderr, /\[dialog_open dialog=alert\]/)

  const hum = fake({ tabs: { list: () => [{ id: 't1' }], lastSecretsOf: () => [PW], humanTurnOf: () => ({ reason: `loggedOut-${PW}` }), cookieValuesOf: async () => [COOKIE], passwordInfo: async () => ({ count: 1, values: [PW], focused: false }) } })
  const h = await run(hum.handle, ['click', '#a'])
  assert.equal(h.code, 'human_turn')
  clean(JSON.stringify(h), '사람 차례 소켓 답')
  const hc = await cli(hum.handle, ['--tab', 't1', 'click', '#a'])
  clean(hc.stderr, '사람 차례 명령줄')
  assert.match(hc.stderr, /\[human_turn reason=/)
})

test('mab js: 실패 줄 끝에도 [code 상태] 가 붙고(종료 코드 1), 영수증 줄은 따로 그대로', async () => {
  const { handle } = fake({ tabs: { dialogOf: () => ({ type: 'confirm', message: '지울까요?' }) } })
  const r = await cli(handle, ['js', '-e', 'await tab("t1").click("#a")'])
  assert.equal(r.code, 1)
  const line = r.stderr.split('\n')[0]
  assert.match(line, /^mab js: \[t1\] 대화 상자가 떠 있습니다.* \[dialog_open dialog=confirm\]$/)
  const n = fake()
  const t = await cli(n.handle, ['js', '-e', 'await tab("t1").run("open", "http://127.0.0.1:9/slow", "--timeout", "600")'])
  assert.equal(t.code, 1)
  assert.match(t.stderr.split('\n')[0], /\[nav_timeout url=http:\/\/127\.0\.0\.1:9\/fast committed=false stopped=true\]$/)
})

test('맞는 wait 꼴 전부는 바른 꼴 거절에 걸리지 않는다 (엔진 공통 옵션을 뺀 길이가 1 이어도)', () => {
  for (const a of [['wait', '--text', '끝'], ['wait', '--load'], ['wait', '--load', 'networkidle'], ['wait', '--fn', '1'], ['wait', '--url', '**/x'], ['wait', '#a', '--timeout', '500'], ['wait', '500'], ['click', '#a', '--new-tab'], ['select', '#s', '--index', '2'], ['open', '--headed', 'http://x']])
    assert.equal(argShapeError('t1', engineView(a)), null, a.join(' '))
  assert.match(argShapeError('t1', engineView(['wait'])), /쓰는 법: mab --tab t1 wait /)
})

test('관문: 가짜 탭에 lastSecretsOf 가 없어도 dialog 필드의 비밀번호 칸 값은 그 자리에서 새로 읽어 가린다', async () => {
  const { handle } = fake({ tabs: { list: () => [{ id: 't1' }], passwordInfo: async () => ({ count: 1, values: [PW], focused: false }), dialogOf: () => ({ type: 'alert', message: `비번 ${PW}` }) } })
  const r = await run(handle, ['get', 'title'])
  assert.equal(r.code, 'dialog_open')
  clean(JSON.stringify(r), '소켓 답')
  assert.match(r.dialog.message, /가림/)
})

test('mab skill 에 오류 꼴 한 줄이 있고 8192바이트 안', () => {
  assert.ok(Buffer.byteLength(SKILL) <= 8192, `${Buffer.byteLength(SKILL)}바이트`)
  assert.match(SKILL, /\[code url=… committed=…\]/)
  assert.match(SKILL, /쓰는 법: mab …/)
})
