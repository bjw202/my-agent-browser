// M12-3: 시험 모드 실제 앱 + 흉내 쪽(127.0.0.1)으로 동작 설명(--label)을 본다. 임시 MAB_HOME, 짧은 /tmp 엔진 소켓 폴더, 조용한 모드(창 앞으로 안 올림, 운영체제 창 없음).
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm123a-'))
const sockDir = fs.mkdtempSync('/tmp/m123s-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PAGES = {
  '/plain': '<!doctype html><meta charset=utf-8><title>평범한 쪽</title><body>안녕</body>',
  '/pw': '<!doctype html><meta charset=utf-8><title>로그인 쪽</title><body><input type=password value="zzpw-1234"></body>',
  '/btn': '<!doctype html><meta charset=utf-8><title>단추 쪽</title><body><button id=b onclick="document.title=\'눌림\'">단추</button><input id=q></body>',
}
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PAGES[q.url.split('?')[0]] ?? '') })
await new Promise((r) => web.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${web.address().port}`
const front = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(알 수 없음)' } }
let app
let frontBefore
test.before(async () => {
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m123s-') && !sockDir.startsWith('/tmp/mab-ab-'))
  frontBefore = front()
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
  assert.ok(log.includes('준비됨'), log.slice(-200))
})
test.after(async () => {
  app?.kill('SIGTERM')
  await sleep(2500)
  if (app && app.exitCode === null) app.kill('SIGKILL')
  web.close()
  fs.rmSync(home, { recursive: true, force: true })
  fs.rmSync(sockDir, { recursive: true, force: true })
})
const run = (tab, args, label) => send({ op: 'run', tab, args, ...(label !== undefined ? { label } : {}) })
const state = async () => (await send({ op: 'label-state' })).data
const waitShown = async (text) => { for (let i = 0; i < 20; i++) { const s = await state(); if (s.shown?.text?.includes(text)) return s; await sleep(150) } return state() }

test('설명이 앱 창에 보이고 쪽 DOM 에는 없다, 관문 표본은 가려진다, 설명 없는 명령은 그대로', async () => {
  const s1 = (await send({ op: 'space-create', name: '설명 시험', url: `${base}/btn` })).data
  const t = s1.tab
  await sleep(700)
  const plain = await run(t, ['click', '#b'])
  assert.equal(plain.ok, true, plain.error)
  assert.equal((await state()).last, null)
  const r = await run(t, ['click', '#b'], '시험 설명')
  assert.equal(r.ok, true, r.error)
  assert.deepEqual(Object.keys(r.data ?? {}).sort(), Object.keys(plain.data ?? {}).sort())
  assert.ok(!JSON.stringify(r).includes('시험 설명'))
  const st = await waitShown('시험 설명')
  assert.equal(st.last.tab, t)
  assert.equal(st.last.text, '시험 설명')
  assert.equal(st.shown.tab, t, '탭 줄 화면이 실제로 그렸다고 알림')
  assert.equal(st.shown.text, `${t} · 시험 설명`)
  // 쪽 DOM·제목에는 없다
  const body = await run(t, ['eval', 'document.documentElement.outerHTML'])
  assert.equal(body.ok, true)
  assert.ok(!JSON.stringify(body).includes('시험 설명'))
  // 명령 인자 가운데의 "--label" 글자는 넣을 글 그대로
  const { parseArgs } = await import(path.join(root, 'src/cli/mab.mjs'))
  const p = parseArgs(['--tab', t, 'fill', '#q', '--label 넣을글'])
  assert.deepEqual(p.req.args, ['fill', '#q', '--label 넣을글'])
  assert.equal((await send(p.req)).ok, true)
  assert.equal((await run(t, ['get', 'value', '#q'])).data.value, '--label 넣을글')
  assert.equal((await state()).last.text, '시험 설명', '인자 가운데 글자는 설명이 아니다')
  // 동작 아닌 명령에 붙이면 한 줄 거절
  const bad = await run(t, ['snapshot'], '설명')
  assert.deepEqual([bad.ok, bad.code], [false, 'usage'])
})

test('비밀번호 값이 든 설명은 가려져 보인다', async () => {
  const sp = (await send({ op: 'space-create', name: '비번 쪽', url: `${base.replace('127.0.0.1', 'localhost')}/pw` })).data
  await sleep(700)
  await run(sp.tab, ['get', 'title']) // 앱이 그 칸 값을 알게 한다
  const sb = (await send({ op: 'space-create', name: '단추', url: `${base}/btn` })).data
  await sleep(700)
  const r = await run(sb.tab, ['click', '#b'], '값 zzpw-1234 넣음')
  assert.equal(r.ok, true, r.error)
  const st = await waitShown('가림')
  assert.ok(!JSON.stringify(st).includes('zzpw-1234'), JSON.stringify(st))
  assert.match(st.shown.text, /가림/)
})

test('로그인한 탭에서 --label 이 붙은 명령은 엔진 전 strict_tab, 없으면 그대로', async () => {
  const sp = (await send({ op: 'space-create', name: '로그인 쪽', url: `${base}/pw` })).data
  await sleep(700)
  await run(sp.tab, ['get', 'title'])
  await send({ op: 'human-done', tab: sp.tab, helper: true, passOn: true })
  const before = await state()
  const r = await run(sp.tab, ['click', 'body'], '설명')
  assert.deepEqual([r.ok, r.code], [false, 'strict_tab'])
  assert.deepEqual((await state()).last, before.last, '설명을 띄우지 않았다')
  const plain = await run(sp.tab, ['click', 'body'])
  assert.equal(plain.ok, true, plain.error)
})

test('앞 앱 이름이 시험 앞뒤로 같다', () => {
  assert.equal(front(), frontBefore)
})
