// M12 감사 must 4 — 시험 1 은 지금 실패해야 함, 대조(시험 2)는 지금도 통과.
// 문제: 이미 받은 상주 호출은 실행 도중 앱이 같은 소켓·같은 공간 ID 의 다른 앱으로 바뀌어도 다음 브라우저 걸음을 새 앱에 보낸다(정체 확인은 요청 수신·주기 검사에만).
// 기대: 걸음을 보내기 직전에도 앱 정체를 봐서, 바뀌었으면 B 에는 run 이 0회, 옛 변수(n)로 만든 답도 돌려주지 않는다.
// 방식: 주기 검사는 길게(60초) 꺼 두고, 호출 도중(sleep 중)에 가짜 앱 A 를 닫고 같은 소켓에 B 를 올린다. 진짜 앱·신호 없음.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { isUp, sleep, startApp } from './helpers/m12-audit-fake.mjs'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync('/tmp/b4a-')
process.env.MAB_HOME = home
process.env.MAB_RESIDENT_POLL_MS = '60000'
delete process.env.AGENT_BROWSER_CDP
const { runResident } = await import(path.join(root, 'src/cli/resident.mjs'))
const cap = () => { const o = { s: '', write(x) { o.s += x } }; return o }
const run = async (p) => { const out = cap(); const err = cap(); const code = await runResident(p, { out, err }); return { code, out: out.s, err: err.s } }
const metaPid = (name) => JSON.parse(fs.readFileSync(path.join(home, 'res', `${name}.json`), 'utf8')).pid
const pids = []
test.after(() => { for (const p of pids) if (isUp(p)) { try { process.kill(p, 'SIGTERM') } catch {} } fs.rmSync(home, { recursive: true, force: true }) })

async function scenario(name, swap) {
  const appA = await startApp({ home, spaces: ['sp1'], title: 'T-A' })
  let appB = null
  try {
    const a = await run({ keep: name, space: 'sp1', code: 'var n = 41' })
    assert.equal(a.code, 0, a.err)
    pids.push(metaPid(name))
    const call = run({ keep: name, code: "(await sleep(1200), (n + 1) + ' ' + (await tab('t1').title()))" })
    await sleep(400)
    if (swap) { await appA.close(); appB = await startApp({ home, spaces: ['sp1'], title: 'T-B' }) }
    const r = await call
    return { r, runsA: appA.runs(), runsB: appB ? appB.runs() : 0 }
  } finally { await appA.close().catch(() => {}); await appB?.close() }
}

test('호출 도중 같은 소켓·같은 공간 ID 의 다른 앱으로 바뀌면 새 앱에 run 을 보내지 않고 옛 변수 답도 없다', { timeout: 30_000 }, async () => {
  const { r, runsB } = await scenario('sw', true)
  assert.equal(runsB, 0, `바뀐 앱 B 가 run 호출을 ${runsB}회 받음`)
  assert.ok(!r.out.includes('42'), `옛 변수로 만든 답을 돌려줌: ${JSON.stringify(r)}`)
})

test('대조: 바뀌지 않으면 run 은 한 번 가고 답에 옛 변수가 쓰인다', { timeout: 30_000 }, async () => {
  const { r, runsA } = await scenario('ns', false)
  assert.equal(runsA, 1)
  assert.equal(r.out, '42 T-A\n', JSON.stringify(r))
})
