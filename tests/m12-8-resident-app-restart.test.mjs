// M12-8 b / M12-7 리뷰 must 5 — 지금 실패해야 함(대조는 지금도 통과).
// 문제: 상주 실행이 앱 소켓의 "연속 불통"만 감시해서, 앱이 끝났다 곧바로 다시 떠 같은 공간 ID 를 돌려주면 옛 변수·묶음이 새 앱으로 넘어간다.
// 기대: 다른 앱 실행이면 상주 실행이 끝난다.
// 알림: 지금 앱 답(space-list·tab-list)에는 앱 실행을 가리는 값(앱 시작 표지)이 없다. 가짜 서버는 runId·appRun·bootId·startedAt·appStart 를
//       최상위와 data 에 모두 싣는다(첫 서버 run-A, 둘째 run-B). 고칠 작업자는 앱 시작 표지를 만들고 이 가짜 서버(b-fake.mjs)의 이름을 맞추면 된다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { isUp, sleep, startFakeApp } from './m12-8-support/resident-fake.mjs'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync('/tmp/b5-')
process.env.MAB_HOME = home
process.env.MAB_RESIDENT_POLL_MS = '100'
delete process.env.AGENT_BROWSER_CDP
const { runResident } = await import(path.join(root, 'src/cli/resident.mjs'))
const cap = () => { const o = { s: '', write(x) { o.s += x } }; return o }
const run = async (p) => { const out = cap(); const err = cap(); const code = await runResident(p, { out, err }); return { code, out: out.s, err: err.s } }
const metaPid = (name) => JSON.parse(fs.readFileSync(path.join(home, 'res', `${name}.json`), 'utf8')).pid
const pids = []
test.after(() => { for (const p of pids) if (isUp(p)) { try { process.kill(p, 'SIGTERM') } catch {} } fs.rmSync(home, { recursive: true, force: true }) })

test('앱이 끝났다 곧바로 다른 앱 실행으로 다시 뜨면(같은 공간 ID) 상주 실행은 끝난다', { timeout: 30_000 }, async () => {
  const app1 = await startFakeApp({ home, spaces: ['sp1'], runId: 'run-A' })
  let app2
  try {
    const r = await run({ keep: 'rs', space: 'sp1', code: 'var a = 1' })
    assert.equal(r.code, 0, r.err)
    const pid = metaPid('rs'); pids.push(pid)
    assert.ok(isUp(pid), '상주 실행이 떠 있어야 함')
    await app1.close()
    app2 = await startFakeApp({ home, spaces: ['sp1'], runId: 'run-B' }) // 같은 소켓·같은 공간 ID, 다른 실행
    for (let i = 0; i < 40 && isUp(pid); i++) await sleep(100)
    assert.ok(!isUp(pid), `다른 앱 실행인데 옛 상주 실행(pid ${pid})이 살아 있음 — 옛 변수·묶음이 새 앱으로 넘어간다`)
  } finally { await app1.close().catch(() => {}); await app2?.close() }
})

test('대조: 같은 앱이 잠깐 바쁜 것(답이 느림)만으로는 상주 실행이 끝나지 않는다', { timeout: 30_000 }, async () => {
  const app = await startFakeApp({ home, spaces: ['sp1'], runId: 'run-A', delayMs: 400 })
  try {
    const r = await run({ keep: 'rb', space: 'sp1', code: 'var b = 1' })
    assert.equal(r.code, 0, r.err)
    const pid = metaPid('rb'); pids.push(pid)
    await sleep(1500) // 감시가 열 번 넘게 돈다
    assert.ok(isUp(pid), '같은 앱이 바쁠 뿐인데 상주 실행이 끝남')
    assert.ok(app.requests.length >= 2)
  } finally { await app.close() }
})
