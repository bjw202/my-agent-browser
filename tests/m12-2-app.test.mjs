// M12-2: 시험 모드 실제 앱 + 흉내 쪽(127.0.0.1)으로 되찾기(끝냄 길만, 주인 없음 길은 꺼짐 2026-12-10)·탭 수 한도를 본다. 임시 MAB_HOME, 짧은 /tmp 엔진 소켓 폴더, 조용한 모드(창 앞으로 안 올림, 운영체제 창 없음).
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm122a-'))
const sockDir = fs.mkdtempSync('/tmp/m122s-')
process.env.MAB_HOME = home
process.env.MAB_ENGINE_SOCKET_DIR = sockDir
const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PAGES = {
  '/plain': '<!doctype html><meta charset=utf-8><title>평범한 쪽</title><body>안녕</body>',
  '/pw': '<!doctype html><meta charset=utf-8><title>로그인 쪽</title><body><input type=password value="zzpw-1234"></body>',
  '/pop': '<!doctype html><meta charset=utf-8><title>창 여는 쪽</title><body><button id=b onclick="window.open(\'/plain\')">열기</button></body>',
}
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PAGES[q.url.split('?')[0]] ?? '') })
await new Promise((r) => web.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${web.address().port}`
const front = () => { try { return execFileSync('osascript', ['-e', 'tell application "System Events" to get name of first process whose frontmost is true'], { encoding: 'utf8' }).trim() } catch { return '(알 수 없음)' } }
let app
let frontBefore
test.before(async () => {
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m122s-') && !sockDir.startsWith('/tmp/mab-ab-'))
  frontBefore = front()
  app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_SPACE_IDLE_MS: '300', MAB_SPACE_MAX_TABS: '3' }, stdio: ['ignore', 'pipe', 'pipe'] })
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
const run = (tab, args) => send({ op: 'run', tab, args })

test('끝낸(finish --keep) 작업 공간의 탭을 새 에이전트가 되찾아 쓰고, 오래 둔 작업 공간은 안 되찾아지고, 사람 차례·로그인한 탭 거절은 그대로, 한도는 지킨다', async () => {
  // 옛 에이전트: s1 에 탭 둘(평범한 쪽 + 비밀번호 칸 쪽).
  const s1 = (await send({ op: 'space-create', name: '옛 일', url: `${base}/plain` })).data
  const b = (await send({ op: 'tab-create', url: `${base}/pw`, space: s1.space })).data.id
  await sleep(700)
  assert.equal((await run(b, ['get', 'title'])).ok, true)
  // 비밀번호 칸 탭은 풀림 꼴 사람 차례(newPasswordField)가 걸린다. 사람이 "그대로 넘기기"를 누른 것을 시험 도우미로 흉내 낸다. 로그인한 탭 표지(strict)는 그대로 남는다.
  assert.equal((await send({ op: 'human-done', tab: b, helper: true, passOn: true })).data?.released, true)
  assert.deepEqual((await send({ op: 'space-reclaim' })).data.reclaimable, [])
  // 사람 차례를 기다리는 탭이 있는 작업 공간은 살아 있다: 따로 두고 되찾기 목록에 없음을 본다
  const sh = (await send({ op: 'space-create', name: '사람 기다림', url: `${base}/plain` })).data
  assert.equal((await send({ op: 'handoff', tab: sh.tab, note: '시험' })).ok, true)
  // 사람이 연 탭(표지 없음): finish 로 돌려주기 전에 찾아 둔다
  const human = (await send({ op: 'tab-list' })).data.tabs.find((t) => t.openedBy === 'human')
  // 오래 조용한 작업 공간은 이번 판에서 되찾기에 오르지 않는다(주인 없음 길 꺼짐): 예전 한도(300ms)를 넘겨 기다린 뒤에도 목록이 비어 있다
  await sleep(1200)
  const s2 = (await send({ op: 'space-create', name: '새 일', url: `${base}/plain` })).data // 새 에이전트
  const s3 = (await send({ op: 'space-create', name: '살아 있는 남', url: `${base}/plain` })).data
  assert.deepEqual((await send({ op: 'space-reclaim' })).data.reclaimable, [], '오래 둔 작업 공간 탭은 목록에 없다')
  for (const id of [s1.tab, b, s1.space]) {
    const r = await send({ op: 'space-reclaim', ids: [id], into: s2.space })
    assert.deepEqual([r.ok, r.code], [false, 'not_reclaimable'], `끝내기 전의 ${id}`)
  }
  // 옛 에이전트가 두 탭을 남기고 끝낸다(finish --keep)
  const fin = await send({ op: 'space-finish', space: s1.space, keep: [s1.tab, b] })
  assert.equal(fin.ok, true, fin.error)
  const list = (await send({ op: 'space-reclaim' })).data.reclaimable
  assert.deepEqual(list.map((c) => c.tab).sort(), [s1.tab, b].sort())
  assert.ok(list.every((c) => c.space === s1.space && c.reason === '끝냄'))
  assert.ok(list.find((c) => c.tab === b).title.includes('로그인 쪽'))
  assert.ok(!list.some((c) => c.tab === sh.tab), '사람 차례 기다리는 탭의 작업 공간은 되찾기 목록에 없다')
  assert.ok(!list.some((c) => c.tab === s3.tab || c.tab === s2.tab || c.tab === human?.id))
  // 남의 살아 있는 탭·사람 탭은 받기 거절
  for (const id of [s3.tab, sh.tab, ...(human ? [human.id] : [])]) {
    const r = await send({ op: 'space-reclaim', ids: [id], into: s2.space })
    assert.deepEqual([r.ok, r.code], [false, 'not_reclaimable'], id)
  }
  // 받기
  const got = await send({ op: 'space-reclaim', ids: [s1.tab, b], into: s2.space })
  assert.equal(got.ok, true, got.error)
  const after = (await send({ op: 'tab-list' })).data.tabs
  assert.equal(after.filter((t) => t.space === s2.space).length, 3)
  assert.ok((await send({ op: 'space-list' })).data.spaces.some((s) => s.id === sh.space))
  assert.ok(!(await send({ op: 'space-list' })).data.spaces.some((s) => s.id === s1.space))
  // 받은 탭에 명령이 간다
  const title = await run(b, ['get', 'title'])
  assert.equal(title.ok, true)
  // 사람 차례·로그인한 탭 상태는 이어져 기존 거절 그대로
  const click = await run(sh.tab, ['click', 'body'])
  assert.deepEqual([click.ok, click.code], [false, 'human_turn'])
  const ev = await run(b, ['eval', 'document.title'])
  assert.equal(ev.ok, false)
  assert.ok(['human_turn', 'strict_tab', 'secret_script'].includes(ev.code), ev.code) // 비밀번호 칸 쪽은 풀림 꼴 사람 차례가 먼저 걸린다
  const bInfo = (await send({ op: 'tab-list' })).data.tabs.find((t) => t.id === b)
  assert.ok(bInfo.strict === true && bInfo.space === s2.space, JSON.stringify(bInfo)) // 로그인한 탭 표지는 되찾아도 그대로
  assert.ok(!JSON.stringify([list, got, ev, click]).includes('zzpw-1234'))
  // 한도: s2 는 3개 = 한도
  const lim = await send({ op: 'tab-create', url: `${base}/plain`, space: s2.space })
  assert.deepEqual([lim.ok, lim.code], [false, 'tab_limit'])
  assert.match(lim.error, /닫을 만한 탭/)
  assert.match(lim.error, /한도 3개/)
  assert.equal((await send({ op: 'tab-list' })).data.tabs.filter((t) => t.space === s2.space).length, 3)
})

test('새 창 탭도 한도에 닿으면 만들지 않고 영수증에 한 줄, 한도 안에서는 그대로 열린다', async () => {
  const s4 = (await send({ op: 'space-create', name: '창 한도 안', url: `${base}/pop` })).data
  await sleep(600)
  const ok = await run(s4.tab, ['click', '#b'])
  assert.equal(ok.ok, true, ok.error)
  assert.equal(ok.data.receipt?.popups?.length, 1, JSON.stringify(ok.data.receipt))
  assert.equal(ok.data.receipt.popupsBlocked, undefined)
  // s4: 탭 둘. 하나 더 만들면 셋(한도), 거기서 다시 누르면 막힌다.
  await send({ op: 'tab-create', url: `${base}/plain`, space: s4.space })
  const n3 = (await send({ op: 'tab-list' })).data.tabs.filter((t) => t.space === s4.space).length
  assert.equal(n3, 3)
  const blocked = await run(s4.tab, ['click', '#b'])
  assert.equal(blocked.ok, true, '쪽 동작 자체는 성공')
  assert.match(blocked.data.receipt?.popupsBlocked ?? '', /새 창 1개를 막았습니다/)
  assert.equal(blocked.data.receipt.popups, undefined)
  await sleep(500)
  assert.equal((await send({ op: 'tab-list' })).data.tabs.filter((t) => t.space === s4.space).length, 3, '새 창 탭이 늘지 않았다')
})

test('앞 앱 이름이 시험 앞뒤로 같다', () => {
  assert.equal(front(), frontBefore)
})
