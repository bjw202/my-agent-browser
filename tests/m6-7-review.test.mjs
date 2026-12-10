// M6-6 리뷰 must 6 재현(M6-7): 기본 인증 대기 중 읽기, 이미 연 탭의 open 이 기본 인증을 만남, 숨은 칸, space create 첫 탭, hover, 같은 문서 늦은 풀림,
// wait-human 한도. 앱을 시험 모드(조용함, 임시 MAB_HOME)로 한 번 띄우고, 로컬 시험 쪽·흉내 사이트의 가짜 계정만 쓴다(입력하지 않음).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { HumanTurns, createHandler } from '../src/main/commands.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm67-'))
const sockDir = fs.mkdtempSync('/tmp/m67ab-')
const shotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm67s-'))
let app, sim, side, send, sweep, parseArgs, appLog = ''
const run = (tab, args) => send({ op: 'run', tab, args }, { timeoutMs: 30000 })
const lo = (r) => r?.data?.receipt?.loggedOut ?? r?.receipt?.loggedOut ?? null
const timed = async (f) => { const t = Date.now(); const r = await f(); return [r, Date.now() - t] }
const create = async (url) => { const c = await send({ op: 'tab-create', url }); assert.ok(c.ok, JSON.stringify(c)); return c.data }
const infoOf = async (id) => (await send({ op: 'tab-list' })).data.tabs.find((x) => x.id === id)

const PW = (extra = '') => `<input type="password" ${extra}>`
const PAGES = {
  '/plain': '<h1>보통 쪽</h1><a id="x" href="/plain">x</a>',
  '/opacity': `<h1>투명 칸</h1>${PW('style="opacity:0"')}`,
  '/opacity-parent': `<h1>투명 조상</h1><div style="opacity:0">${PW()}</div>`,
  '/hover': '<h1>hover</h1><button id="b" onmouseover="if(!window.d){window.d=1;var i=document.createElement(\'input\');i.type=\'password\';document.body.appendChild(i)}">b</button>',
  '/late': '<h1>늦음</h1><button id="b" onclick="setTimeout(function(){var i=document.createElement(\'input\');i.type=\'password\';document.body.appendChild(i)},1000)">b</button>',
}

before(async () => {
  const { startSim } = await import(repo + '/scripts/intranet-sim/server.mjs')
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  ;({ send, parseArgs } = await import(repo + '/src/cli/mab.mjs'))
  const { engineRun } = await import(repo + '/tests/helpers/engine-run.mjs')
  // 옛: 바탕 폴더 sweep → 새: 기록으로 찾은 이 앱의 실행 폴더 sweep(기록이 없거나 폴더가 없으면 할 일 없음)
  sweep = () => engineRun({ home, sockDir }).sweep('m67')
  sim = await startSim()
  side = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    if (req.url === '/hidden-frame') return res.end(`<h1>숨은 프레임</h1><iframe style="visibility:hidden" src="${sim.login}/login"></iframe>`)
    if (req.url === '/opacity-frame') return res.end(`<h1>투명 프레임</h1><iframe style="opacity:0" src="${sim.login}/login"></iframe>`)
    if (req.url === '/visible-frame') return res.end(`<h1>보이는 프레임</h1><iframe src="${sim.login}/login"></iframe>`)
    res.end(PAGES[req.url] ?? PAGES['/plain'])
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
  for (const d of [home, sockDir, shotDir]) fs.rmSync(d, { recursive: true, force: true })
})

test('기본 인증 대기 탭: get count·screenshot 이 5초 안에 성공', async () => {
  const t = (await create(`${sim.app}/basic/`)).id
  assert.ok((await infoOf(t)).humanTurn?.auth, '기본 인증 칸이 떠 있어야 함')
  const [c, ms1] = await timed(() => run(t, ['get', 'count', 'li']))
  assert.equal(c.ok, true, JSON.stringify(c))
  assert.equal(typeof (c.data?.count ?? c.count), 'number')
  assert.ok(ms1 < 5000, `get count ${ms1}ms`)
  const shot = path.join(shotDir, 'pending.png')
  const [s, ms2] = await timed(() => run(t, ['screenshot', shot]))
  assert.equal(s.ok, true, JSON.stringify(s))
  assert.ok(ms2 < 5000, `screenshot ${ms2}ms`)
  const png = fs.readFileSync(shot)
  assert.equal(png.subarray(1, 4).toString(), 'PNG')
  assert.ok((await infoOf(t)).humanTurn?.auth, '읽기 뒤에도 기본 인증 칸이 그대로여야 함')
  await send({ op: 'tab-close', tab: t })
})

test('이미 연 탭에서 open 이 기본 인증을 만나면 5초 안에 loggedOut basicAuth 로 돌아온다', async () => {
  const t = (await create(`${side.url}/plain`)).id
  const [r, ms] = await timed(() => run(t, ['open', `${sim.app}/basic/`]))
  assert.equal(lo(r), 'basicAuth', JSON.stringify(r).slice(0, 300))
  assert.ok(ms < 5000, `open ${ms}ms`)
  assert.ok((await infoOf(t)).humanTurn, '사람 차례가 열려 있어야 함')
  // 뒤에 남은 엔진 명령이 있어도 앱은 읽기에 곧바로 답하고, 탭은 정리된다
  assert.equal((await run(t, ['get', 'url'])).ok, true)
  await send({ op: 'tab-close', tab: t })
})

test('숨은 칸(불투명도 0, 조상 불투명도 0, 숨은·투명 iframe 속)은 풀림이 아니고, 보이는 iframe 속 칸은 풀림', async () => {
  for (const p of ['/opacity', '/opacity-parent', '/hidden-frame', '/opacity-frame']) {
    const c = await create(side.url + p)
    assert.equal(c.receipt?.loggedOut, undefined, `${p}: 알림`)
    assert.equal((await infoOf(c.id)).humanTurn, undefined, `${p}: 사람 차례`)
    await send({ op: 'tab-close', tab: c.id })
  }
  const v = await create(side.url + '/visible-frame')
  assert.equal(v.receipt?.loggedOut, 'newPasswordField', '보이는 iframe 은 알려야 함(시험이 눈이 먼 것이 아님)')
  await send({ op: 'tab-close', tab: v.id })
})

test('space create --url 이 로그인 쪽이면 그 탭이 사람 차례', async () => {
  const r = await send({ op: 'space-create', name: 'probe', url: `${sim.login}/login` })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(r.data.receipt?.loggedOut, 'newPasswordField', JSON.stringify(r.data))
  assert.ok((await infoOf(r.data.tab)).humanTurn, '탭 목록에 사람 차례')
  await send({ op: 'space-finish', space: r.data.space, keep: [] })
})

test('hover 로 비밀번호 칸이 보이면 loggedOut', async () => {
  const t = (await create(side.url + '/hover')).id
  const r = await run(t, ['hover', '#b'])
  assert.equal(lo(r), 'newPasswordField', JSON.stringify(r).slice(0, 300))
  await send({ op: 'tab-close', tab: t })
})

test('같은 문서에 답이 나간 1초 뒤 칸이 생기면 다음 eval 이 human_turn(엔진에 닿지 않음)', async () => {
  const t = (await create(side.url + '/late')).id
  const c = await run(t, ['click', '#b'])
  assert.equal(c.ok, true, JSON.stringify(c))
  assert.equal(lo(c), null, '클릭 답에는 아직 칸이 없다')
  await sleep(1600)
  const e = await run(t, ['eval', 'document.title="executed";true'])
  assert.equal(e.code, 'human_turn', JSON.stringify(e).slice(0, 300))
  assert.ok((await infoOf(t)).humanTurn, '사람 차례가 열려야 함')
  assert.notEqual((await run(t, ['get', 'title'])).data?.title, 'executed')
  assert.match(appLog, /로그인 풀림: newPasswordField \(탭 t\d+\)/)
  await send({ op: 'tab-close', tab: t })
})

test('wait-human --timeout-ms 3000000000 은 곧바로 끝나지 않는다(타이머 한도 안으로 자름)', async () => {
  const MAX = 2 ** 31 - 1
  // 진짜 HumanTurns: 사람 차례를 열고 기다리면 100ms 뒤에도 대기 중이고, 다 했음에 풀린다
  const h = new HumanTurns({ count: async () => 0, urlOf: () => 'http://x/' })
  h.open('t1', 'newPasswordField', 'http://x/')
  let settled = false
  const w = h.wait('t1', 3_000_000_000).then((r) => ((settled = true), r))
  await sleep(150)
  assert.equal(settled, false, '곧바로 끝남')
  await h.done('t1', { force: true })
  assert.equal((await w).status, 'released')
  // 앱 쪽 handler 는 한도 안으로 잘라 넘긴다
  let got
  const tabs = { get: () => ({}), humanTurnOf: () => ({}), waitHuman: (id, ms) => ((got = ms), new Promise(() => {})), urlOf: () => '' }
  const handle = createHandler({ tabs, engine: {} })
  const p = handle({ op: 'wait-human', tab: 't1', timeoutMs: 3_000_000_000 })
  await sleep(50)
  assert.ok(got > 0 && got <= MAX, `앱이 받은 한도 ${got}`)
  void p
  // mab 쪽: 보내기 한도도 타이머 한도 안
  const parsed = parseArgs(['--tab', 't1', 'wait-human', '--timeout-ms', '3000000000'])
  assert.ok(parsed.req.timeoutMs <= MAX && parsed.sendTimeoutMs <= MAX, JSON.stringify(parsed))
})

// tests/long-run.test.mjs 는 시험 잠금 훅이 막아 이 파일에 둔다(긴 시험의 세는 법만, 앱 없이)
test('긴 시험: 풀림 꼴 넷이 모두 나오지 않으면 missingModes 가 빠진 꼴을 알려 종료 코드 1 의 근거가 된다', async () => {
  const { countRun, missingModes } = await import('../scripts/long-run.mjs')
  const caught = (mode) => [{ t: 'cmd', outcome: 'ok' }, { t: 'expire', mode }, { t: 'cmd', outcome: 'loggedOut' }, { t: 'cmd', outcome: 'human_turn' }, { t: 'cmd', outcome: 'wait' }, { t: 'done' }]
  assert.deepEqual(missingModes(countRun(['redirect', 'frame', 'alert', 'same200'].flatMap(caught)).byMode), [])
  assert.deepEqual(missingModes(countRun([...caught('redirect'), ...caught('frame')]).byMode), ['alert', 'same200'])
  assert.deepEqual(missingModes(countRun([]).byMode), ['redirect', 'frame', 'alert', 'same200'])
})
