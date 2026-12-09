// M12-8 b / M12-7 리뷰 must 6 — 지금 실패해야 함: 시험 1·2. 대조(시험 3)는 지금도 통과.
// 문제: 상주 실행의 변환기(resident.mjs transformTopLevel)가 for 머리의 var, 레이블 아래 var 를 놓쳐
//       await 가 든 호출(async 감싸개)에서 그 변수가 다음 호출로 이어지지 않는다.
// 방식: 변환기만 부르지 않고 진짜 상주 실행(가짜 앱 서버에 붙음)에 runResident 로 두 호출을 보낸다 — 실제 VM 감싸개와 같은 길.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { isUp, startFakeApp } from './m12-8-support/resident-fake.mjs'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync('/tmp/b6-')
process.env.MAB_HOME = home
delete process.env.AGENT_BROWSER_CDP
const { runResident } = await import(path.join(root, 'src/cli/resident.mjs'))
const cap = () => { const o = { s: '', write(x) { o.s += x } }; return o }
const run = async (p) => { const out = cap(); const err = cap(); const code = await runResident(p, { out, err }); return { code, out: out.s, err: err.s } }
let app
const names = []
test.before(async () => { app = await startFakeApp({ home, spaces: ['sp1'], runId: 'run-A' }) })
test.after(async () => {
  for (const n of names) { try { const pid = JSON.parse(fs.readFileSync(path.join(home, 'res', `${n}.json`), 'utf8')).pid; if (isUp(pid)) process.kill(pid, 'SIGTERM') } catch {} }
  await app?.close(); fs.rmSync(home, { recursive: true, force: true })
})
const twoCalls = async (name, first, second) => {
  names.push(name)
  const a = await run({ keep: name, space: 'sp1', code: first })
  assert.equal(a.code, 0, a.err)
  return run({ keep: name, code: second })
}

test('for (var i …) {} 뒤 await 가 있는 호출의 var 가 다음 호출로 이어진다', { timeout: 30_000 }, async () => {
  const b = await twoCalls('hf', 'for (var i = 0; i < 2; i++) {} await Promise.resolve()', 'typeof i')
  assert.equal(b.out, 'number\n', `다음 호출에서 typeof i = ${JSON.stringify(b.out)} ${b.err}`)
})

test('레이블 아래 lbl: { var k = 1 } 뒤 await 가 있는 호출의 var 가 이어진다', { timeout: 30_000 }, async () => {
  const b = await twoCalls('hl', 'lbl: { var k = 1 } await 0', 'typeof k')
  assert.equal(b.out, 'number\n', `다음 호출에서 typeof k = ${JSON.stringify(b.out)} ${b.err}`)
})

test('대조: 맨 위 var a = 1; await 0 은 지금도 이어진다', { timeout: 30_000 }, async () => {
  const b = await twoCalls('ht', 'var a = 1; await 0', 'typeof a')
  assert.equal(b.out, 'number\n', b.err)
})
