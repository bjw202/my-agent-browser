// M7-1 (감사 ①): 쿠키·저장소 값과 로그인 표 꼴 값 가림.
// 1부: 앱 없이 가짜 탭·가짜 엔진이 값이 든 답을 돌려주게 하고 처리기(createHandler)를 거친 답에 값 글자가 0회인지 본다.
// 2부: 앱을 시험 모드(조용함, 임시 MAB_HOME·엔진 소켓 폴더)로 한 번 띄우고 흉내 사이트(가짜 계정)에 도우미로 로그인한 탭에서 같은 것을 본다.
// 값은 이 파일 안의 가짜 글자(1부)이거나, 쪽이 받은 요청 머리에서 읽은 것(2부)이다. 값 글자는 출력·기록에 쓰지 않고 횟수만 센다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { COOKIE_MASK, STORAGE_MASK, TICKET_MASK, createHandler, cookieSecretForms, maskTickets, maskableCookieValue } from '../src/main/commands.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const count = (hay, needle) => (needle ? String(hay).split(needle).length - 1 : 0)

// ───────── 1부: 가짜 응답 ─────────
const ENDPOINT = `ws://127.0.0.1:49231/${'d'.repeat(64)}`
const COOKIE = 'FAKE-cookie-VALUE-7788aabb'
const COOKIE2 = 'FAKE-second-cookie-9911ccdd'
const LS = 'FAKE-storage-VALUE-5544eeff'
const TICKET = 'FAKE-ticket-3322gghh'
const TURL = `http://127.0.0.1:9/sso?ticket=${TICKET}&next=%2F`

function fake({ engine, urlOf = () => 'http://127.0.0.1:9/x', cookies = [COOKIE, COOKIE2] } = {}) {
  const tabs = {
    get: () => ({}), endpointOf: () => ENDPOINT, dialogOf: () => null, urlOf,
    list: () => [{ id: 't1', title: 'x', url: TURL, owner: null }],
    cookieValuesOf: async () => cookies, allCookieValues: async () => cookies,
    takeReceipt: () => ({ popups: [] }),
  }
  return createHandler({ tabs, engine: { run: async (id, ep, args) => engine(args) }, settleMs: 0 })
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })
const clean = (out, ...values) => { for (const v of values) assert.equal(count(JSON.stringify(out), v), 0, `값 글자 ${count(JSON.stringify(out), v)}회`) }

test('가짜 엔진: cookies·cookies get 은 이름·메타만, 값은 가림', async () => {
  const list = { cookies: [{ name: 'intranet_sid', value: COOKIE, domain: '127.0.0.1', path: '/', expires: -1, httpOnly: true, secure: false, sameSite: 'Lax' }, { name: 'pref', value: COOKIE2, domain: '127.0.0.1', path: '/' }] }
  const h = fake({ engine: () => ({ success: true, data: list }) })
  for (const args of [['cookies'], ['cookies', 'get'], ['cookies', 'get', '--json']]) {
    const r = await run(h, args.filter((a) => a !== '--json'))
    assert.equal(r.ok, true)
    clean(r, COOKIE, COOKIE2)
    const c = r.data.cookies
    assert.deepEqual(c.map((x) => x.name), ['intranet_sid', 'pref'])
    assert.equal(c[0].value, COOKIE_MASK)
    assert.equal(c[0].domain, '127.0.0.1')
    assert.equal(c[0].httpOnly, true)
    assert.equal(c[0].sameSite, 'Lax')
  }
})

test('가짜 엔진: storage 읽기는 키만, 값은 가림(목록·get 키·세션 저장소)', async () => {
  const shapes = [
    { data: { prefs: LS, theme: 'dark-mode-x' } },
    { key: 'prefs', value: LS },
    { value: LS },
    { entries: [{ key: 'prefs', value: LS }] },
  ]
  for (const args of [['storage', 'local'], ['storage', 'local', 'prefs'], ['storage', 'session'], ['storage', 'session', 'prefs']]) {
    for (const data of shapes) {
      const h = fake({ engine: () => ({ success: true, data }) })
      const r = await run(h, args)
      assert.equal(r.ok, true)
      clean(r, LS, 'dark-mode-x')
      // M7-8: 목록 명령(키 없이 부름)은 답 모양으로 짐작하지 않고 글자 값을 모두 가린다(M7-7 must 1). { key, value } 두 칸뿐인 답은 키 이름 자리의 값도 가려진다.
      // M7-14 must 12: 키가 남았는지는 입력 자료가 아니라 돌려받은 답 r 에서 본다(반환에서 key 칸이 사라지면 실패해야 한다).
      const listCmd = args.length === 2
      const keySlot = (o) => (listCmd ? STORAGE_MASK : o.key === undefined ? undefined : 'prefs') // 목록 명령은 key 칸이 남되 값은 가림, 키를 부른 명령은 키 이름이 그대로
      if (data.data) assert.deepEqual(Object.keys(r.data.data), ['prefs', 'theme'], '객체 꼴: 키 이름(객체의 키)은 남아야 함')
      else if (data.entries) {
        assert.equal(r.data.entries.length, 1)
        assert.ok('key' in r.data.entries[0], '목록 항목의 key 칸이 답에 남아야 함')
        assert.equal(r.data.entries[0].key, keySlot({ key: 1 }), listCmd ? '목록 명령: key 칸 값은 가림 글자' : '키를 부른 명령: 키 이름이 답에 남아야 함')
        assert.equal(r.data.entries[0].value, STORAGE_MASK)
      } else if (data.key !== undefined) {
        assert.ok('key' in r.data, 'key 칸이 답에 남아야 함')
        assert.equal(r.data.key, keySlot({ key: 1 }), listCmd ? '목록 명령: key 칸 값은 가림 글자' : '키를 부른 명령: 키 이름이 답에 남아야 함')
        assert.equal(r.data.value, STORAGE_MASK)
      } else {
        assert.ok(!('key' in r.data), '키 없는 답에 key 칸이 생기면 안 됨')
        assert.equal(r.data.value, STORAGE_MASK)
      }
      assert.ok(JSON.stringify(r).includes(STORAGE_MASK))
    }
  }
})

test('가짜 엔진: eval·get text·html 에 찍힌 쿠키 값, 실패 답(오류 글)의 값, 영수증 주소의 표도 가림', async () => {
  const doc = `intranet_sid=${COOKIE}; pref=${COOKIE2}`
  for (const args of [['eval', 'document.cookie'], ['get', 'text', 'body'], ['get', 'html', 'body'], ['snapshot']]) {
    const r = await run(fake({ engine: () => ({ success: true, data: { result: doc, text: doc, html: `<p>${doc}</p>`, snapshot: doc, nested: [{ u: encodeURIComponent(COOKIE) }] } }) }), args)
    assert.equal(r.ok, true)
    clean(r, COOKIE, COOKIE2, encodeURIComponent(COOKIE))
    assert.ok(JSON.stringify(r).includes('intranet_sid='), '쿠키 이름은 남음')
  }
  const bad = await run(fake({ engine: () => ({ success: false, error: `실패: 쿠키 ${COOKIE} / 주소 ${TURL}` }) }), ['click', '#a'])
  assert.equal(bad.ok, false)
  clean(bad, COOKIE, TICKET)
  assert.ok(bad.error.includes(TICKET_MASK))
  // 영수증: 누른 뒤 바뀐 주소(표 꼴)
  let n = 0
  const rcpt = await run(fake({ engine: () => ({ success: true, data: {} }), urlOf: () => (n++ ? TURL : 'http://127.0.0.1:9/before') }), ['click', '#a'])
  assert.equal(rcpt.ok, true)
  assert.ok(rcpt.data.receipt?.url, '영수증에 바뀐 주소가 있어야 함')
  clean(rcpt, TICKET)
})

test('탭 목록·get url·쓰기·모든 탭의 값 섞임: 표 값은 가리고 쿠키 값은 어느 탭 답에서도 가림', async () => {
  const h = fake({ engine: (args) => ({ success: true, data: { url: TURL, ok: args[0] === 'cookies' ? 'set' : 'x' } }) })
  const list = await h({ op: 'tab-list' })
  clean(list, TICKET)
  assert.ok(JSON.stringify(list).includes('ticket='))
  clean(await run(h, ['get', 'url']), TICKET)
  // cookies set 은 지금 규칙 그대로 엔진까지 가고, 답에 값이 되돌아와도 가림
  const set = await run(fake({ engine: () => ({ success: true, data: { echoed: COOKIE } }) }), ['cookies', 'set', 'a', COOKIE])
  assert.equal(set.ok, true)
  clean(set, COOKIE)
  // 지우기 거절은 그대로
  const clear = await run(h, ['cookies', 'clear'])
  assert.equal(clear.ok, false)
  assert.equal(clear.code, 'usage')
})

test('표 꼴 질의 이름·사용자 정보 가림 기준', () => {
  const m = (u) => maskTickets(u)
  for (const name of ['ticket', 'TOKEN', 'access_token', 'id_token', 'session', 'sessionid', 'sid', 'auth', 'code', 'key', 'password', 'pw', 'api_key']) {
    const out = m(`https://a.test/p?x=1&${name}=SECRETVAL99&y=2`)
    assert.equal(count(out, 'SECRETVAL99'), 0, name)
    assert.ok(out.includes('x=1') && out.includes('y=2'), `${name}: 다른 질의는 그대로`)
  }
  assert.equal(count(m('https://u:pw12345@host.test/a'), 'pw12345'), 0)
  assert.ok(m('https://u:pw12345@host.test/a').includes('host.test/a'))
  // 다른 주소 안에 부호로 싸여 든 꼴
  assert.equal(count(m(`http://a/login?next=${encodeURIComponent('http://b/sso?ticket=NESTEDVAL77&x=1')}`), 'NESTEDVAL77'), 0)
  // 표가 아닌 이름·평범한 글은 그대로
  for (const keep of ['https://a.test/p?page=2&q=hello', '평범한 글 key 와 code 가 낱말로만 나옴', 'a=b&c=d']) assert.equal(m(keep), keep)
  // 값 기준: 4자 미만·흔한 값은 가리지 않는다
  for (const v of ['1', 'true', 'abc', '2026', 'none']) assert.equal(maskableCookieValue(v), false, v)
  for (const v of ['abcd', 'a1b2c3d4', 'FAKE-cookie-VALUE']) assert.equal(maskableCookieValue(v), true, v)
  // 좁힘: 평범한 낱말은 모양 기준에서 빠지고, 로그인 쿠키({sensitive})는 4자 이상이면 늘 가림
  assert.deepEqual(cookieSecretForms(['dashboard', 'dark', 'a1b2c3d4e5']), ['a1b2c3d4e5'])
  assert.deepEqual(cookieSecretForms([{ value: 'dashboard', sensitive: true }]), ['dashboard'])
})

test('가짜 엔진: 쿠키 값이 짧거나 흔하면 답을 망가뜨리지 않는다', async () => {
  const h = fake({ cookies: ['1', 'true', 'abc'], engine: () => ({ success: true, data: { text: '값 1 은 true 이고 abc 입니다' } }) })
  assert.equal((await run(h, ['get', 'text', 'body'])).data.text, '값 1 은 true 이고 abc 입니다')
})

// ───────── 2부: 진짜 앱 한 번 ─────────
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm71-'))
const sockDir = fs.mkdtempSync('/tmp/m71ab-')
let app, sim, side, send, sweep, appLog = '', cookieSeen = null, acct, helper, mabMain
const BAD_TICKET = 'REAL-bad-ticket-4455iijj'
const PAGE_COOKIE = 'REAL-page-cookie-6677kkll'
const PAGE_LS = 'REAL-page-storage-8899mmnn'
const PLAIN = '평범한 글 그대로 가야 하는 문장입니다'
const rr = (tab, args) => send({ op: 'run', tab, args }, { timeoutMs: 30000 })
const asText = (r) => JSON.stringify(r)

before(async () => {
  const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send, main: mabMain } = await import(repo + '/src/cli/mab.mjs'))
  helper = await import(repo + '/scripts/helper.mjs')
  acct = JSON.parse(fs.readFileSync(path.join(repo, 'scripts/intranet-sim/accounts.json'), 'utf8')).accounts[0]
  const { engineRun } = await import(repo + '/tests/helpers/engine-run.mjs')
  // 옛: 바탕 폴더 sweep → 새: 기록으로 찾은 이 앱의 실행 폴더 sweep(기록이 없거나 폴더가 없으면 할 일 없음)
  sweep = () => engineRun({ home, sockDir }).sweep('m71')
  sim = await startSim()
  // 쿠키는 포트와 상관없이 호스트(127.0.0.1)에 붙으므로, 이 쪽 서버가 받은 요청 머리에서 세션 쿠키 값을 알 수 있다(시험이 값을 아는 길)
  side = http.createServer((req, res) => {
    const m = /intranet_sid=([^;\s]+)/.exec(req.headers.cookie ?? '')
    if (m) cookieSeen = m[1]
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': `pagec=${PAGE_COOKIE}; Path=/` })
    // M7-14 must 12: 비밀 값을 서버가 화면 글에 직접 싣는다(로그인한 탭에서는 eval 이 거절돼 쪽 안에서 올릴 수 없다). 세션 쿠키·쪽 쿠키·저장소 값이 글로 보이는 쪽.
    res.end(`<h1>${PLAIN}</h1><p id="ck">세션 ${m ? m[1] : ''}</p><p id="pc">쪽쿠키 ${PAGE_COOKIE}</p><p id="ls">저장소 ${PAGE_LS}</p><script>var v='${PAGE_LS.slice(0, 10)}'+'${PAGE_LS.slice(10)}';localStorage.setItem('prefs',v);sessionStorage.setItem('sprefs',v)</script>`)
  })
  await new Promise((r) => side.listen(0, '127.0.0.1', r))
  side.url = `http://127.0.0.1:${side.address().port}`
  app = spawn(path.join(repo, 'node_modules/.bin/electron'), ['.'], { cwd: repo, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  app.stdout.on('data', (d) => (appLog += d))
  app.stderr.on('data', (d) => (appLog += d))
  for (let i = 0; i < 80 && !appLog.includes('준비됨'); i++) await sleep(250)
  assert.ok(appLog.includes('준비됨'), '앱이 뜨지 않음: ' + appLog.slice(-300))
})

after(async () => {
  if (app && app.exitCode === null && app.signalCode === null) {
    const gone = new Promise((r) => app.once('exit', r))
    app.kill('SIGTERM')
    await Promise.race([gone, sleep(8000)])
    if (app.exitCode === null && app.signalCode === null) app.kill('SIGKILL')
  }
  await sweep?.()
  await sim?.close()
  side?.close()
  for (const d of [home, sockDir]) fs.rmSync(d, { recursive: true, force: true })
})

test('진짜 앱: 로그인한 탭의 cookies·storage·eval·mab js·표 주소·앱 기록에 값 글자 0회', async () => {
  // 흉내 사이트에 도우미로 로그인(사람 몫을 시험이 대신)
  const c = await send({ op: 'tab-create', url: `${sim.app}/list` })
  assert.ok(c.ok, asText(c))
  const t = c.data.id
  await helper.login(t, acct, { sendFn: send })
  for (let i = 0; i < 40; i++) {
    if ((await rr(t, ['get', 'url'])).data?.url?.startsWith(sim.app)) break
    await sleep(250)
  }
  await helper.done(t, { sendFn: send }).catch(() => {})
  // 같은 호스트의 다른 쪽을 열어 세션 쿠키 값을 시험이 알게 하고, 쪽이 넣은 쿠키·저장소 값도 만든다
  assert.equal((await rr(t, ['open', `${side.url}/page`])).ok, true)
  await sleep(500)
  assert.ok(cookieSeen && cookieSeen.length >= 8, '세션 쿠키가 쪽 요청에 실려야 함')
  const SID = cookieSeen
  const outs = []
  const keep = (label, r) => (outs.push([label, asText(r)]), r)

  // cookies / cookies get: 이름은 있고 값은 없음
  const ck = keep('cookies', await rr(t, ['cookies']))
  // M7-8(D-18): 로그인한 탭은 cookies·storage·eval 을 엔진에 보내지 않고 strict_tab 으로 거절한다(값 0회 단언은 아래에서 그대로)
  assert.equal(ck.code, 'strict_tab', asText(ck).slice(0, 300))
  const cg = keep('cookies get', await rr(t, ['cookies', 'get']))
  assert.equal(cg.code, 'strict_tab', asText(cg).slice(0, 300))
  // storage 읽기: 키는 있고 값은 없음
  const sl = keep('storage local', await rr(t, ['storage', 'local']))
  assert.equal(sl.code, 'strict_tab', asText(sl).slice(0, 300))
  const sg = keep('storage local get', await rr(t, ['storage', 'local', 'prefs']))
  assert.equal(sg.code, 'strict_tab', asText(sg).slice(0, 300))
  const ss = keep('storage session', await rr(t, ['storage', 'session']))
  assert.equal(ss.code, 'strict_tab')
  // eval document.cookie, get text/html 에 찍힌 값
  const ev = keep('eval cookie', await rr(t, ['eval', 'document.cookie']))
  assert.equal(ev.code, 'strict_tab', asText(ev).slice(0, 300))
  keep('eval cookie html', await rr(t, ['eval', 'document.body.innerHTML + document.cookie']))
  // 값이 화면 글로 실린 쪽(서버가 직접 싣는다)을 로그인한 탭에서 읽는다: get text·snapshot 답에서 값은 0회, 가림 글자는 실제로 쓰여야 한다(M7-14 must 12).
  // 이 시험이 보는 것은 "쿠키 보관소·저장소 보관소의 값이 그대로 화면 글에 들어간 경우 지금 관문이 가리는가"이다(화면 글이 비밀인지의 방침은 D-18 주인 결정 전).
  const ckText = keep('get text ck', await rr(t, ['get', 'text', '#ck']))
  const pcText = keep('get text pc', await rr(t, ['get', 'text', '#pc']))
  const lsText = keep('get text ls', await rr(t, ['get', 'text', '#ls']))
  const snap = keep('snapshot', await rr(t, ['snapshot']))
  for (const [label, r] of [['ck', ckText], ['pc', pcText], ['ls', lsText], ['snapshot', snap]]) assert.equal(r.ok, true, `${label}: 읽기가 허용돼야 한다: ${asText(r).slice(0, 200)}`)
  assert.ok(count(asText(ckText), COOKIE_MASK) >= 1, '세션 쿠키 값 자리에 쿠키 가림 글자가 있어야 함')
  assert.ok(count(asText(pcText), COOKIE_MASK) >= 1, '쪽 쿠키 값 자리에 쿠키 가림 글자가 있어야 함')
  assert.ok(count(asText(lsText), STORAGE_MASK) >= 1, '저장소 값 자리에 저장소 가림 글자가 있어야 함')
  assert.ok(count(asText(snap), COOKIE_MASK) + count(asText(snap), STORAGE_MASK) >= 3, 'snapshot 답에도 가림 글자가 실제로 쓰여야 함')
  keep('get html', await rr(t, ['get', 'html', 'body']))
  // mab js 반환
  let jsOut = ''
  const jsErr = { write: (s) => (jsOut += s) }
  const code = await mabMain(['js', '-e', `const p = tab(${JSON.stringify(t)}); return { c: await p.eval(() => document.cookie), t: await p.text('#ck'), h: await p.html('body') }`], { out: { write: (s) => (jsOut += s) }, err: jsErr })
  assert.notEqual(code, 0, 'mab js 의 eval 걸음은 로그인한 탭에서 거절된다(D-18)')
  outs.push(['mab js', jsOut])
  // 평상시 쪽의 읽기는 그대로
  const txt = keep('get text h1', await rr(t, ['get', 'text', 'h1']))
  assert.ok(asText(txt).includes(PLAIN), '쿠키와 상관없는 글은 그대로')
  const ev2 = await rr(t, ['eval', '1 + 41'])
  assert.equal(ev2.code, 'strict_tab')
  // 탭 목록
  outs.push(['tab list', asText(await send({ op: 'tab-list' }))])

  // /sso?ticket= 를 거친 주소·영수증·오류·탭 목록
  const o = keep('open sso', await rr(t, ['open', `${sim.app}/sso?ticket=${BAD_TICKET}&next=%2F`]))
  keep('get url', await rr(t, ['get', 'url']))
  keep('eval href', await rr(t, ['eval', 'location.href']))
  keep('wait url fail', await rr(t, ['wait', '--url', '**/never-here', '--timeout', '600']))
  outs.push(['tab list 2', asText(await send({ op: 'tab-list' }))])
  outs.push(['tab create', asText(await send({ op: 'tab-create', url: `${sim.app}/sso?ticket=${BAD_TICKET}2&next=%2F` }))])
  assert.ok(o.ok !== undefined)
  await sleep(300)

  // 앱 기록까지 모아 센다(값·표·비밀번호 글자는 횟수만)
  outs.push(['앱 기록', appLog])
  const report = {}
  for (const [label, text] of outs) {
    report[label] = [SID, PAGE_COOKIE, PAGE_LS, BAD_TICKET, acct.password].map((v) => count(text, v))
    assert.deepEqual(report[label], [0, 0, 0, 0, 0], `${label}: 값 글자 횟수 [세션쿠키, 쪽쿠키, 저장소값, 표, 비밀번호]`)
  }
  for (const [label, text] of outs) assert.equal(count(text, encodeURIComponent(SID)) + count(text, encodeURIComponent(PAGE_COOKIE)), 0, label)
  // 가림 글자가 실제로 쓰였다(그냥 비어서 0 이 된 것이 아님)
  // M7-8(D-18): 이 탭은 로그인한 탭이라 cookies·storage 는 거절됐다(가림 글자가 나올 답이 없음). 가림 글자가 실제로 쓰이는 길은 가짜 엔진 시험과 m2(가) 가 본다.
  assert.ok(ck.code === 'strict_tab' && sl.code === 'strict_tab')
  assert.ok(outs.find(([l]) => l === 'tab list 2')[1].includes('ticket='), '표 질의 이름은 남고 값만 가려짐')
  assert.ok(outs.find(([l]) => l === 'tab list 2')[1].includes(TICKET_MASK) || outs.find(([l]) => l === 'tab list 2')[1].includes(encodeURIComponent(TICKET_MASK)))
  await send({ op: 'tab-close', tab: t })
})
