// M12 감사4 must 3 — 시험 마무리 도우미는 이미 끝난(거둬진) 손잡이에 어떤 신호도 보내지 않는다.
// 재현: .rail/check/M12-audit3b/lib.mjs 의 killOwn 은 묶음이 닫힌 뒤에도 숫자 그룹 번호(-pid)·pid 로 SIGKILL 을 보낸다. 번호가 다시 쓰이면 남의 것에 갈 수 있다.
// 계약: tests/helpers/own-procs.mjs 의 `export function cleanupOwn(child)` — child.exitCode === null && child.signalCode === null 일 때만 손잡이로(child.kill('SIGKILL')) 닫고,
//   그룹 신호는 그 우두머리 손잡이가 아직 거둬지지 않은 동안에만 보낸다. 끝난 손잡이에는 숫자 pid·그룹 번호 포함 어떤 신호도 없다.
// 지금 실패해야 함: ① ②(도우미 파일이 아직 없음). ③ 은 killOwn 을 가져오는 tests 파일이 있으면 실패, 파일이 없으면 건너뜀으로 숫자에 드러난다.
// 자식은 이 시험이 띄운 무해한 node 만, 자기 손잡이로 닫는다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const helperPath = path.join(root, 'tests/helpers/own-procs.mjs')
const load = async () => (await import(helperPath)).cleanupOwn

test('① 이미 끝난 손잡이를 넘기면 process.kill 0회·child.kill 도 신호를 보내지 않는다', async () => {
  const cleanupOwn = await load()
  assert.equal(typeof cleanupOwn, 'function')
  const child = spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' })
  await new Promise((r) => child.once('exit', r))
  assert.ok(child.exitCode !== null || child.signalCode !== null)
  const realProcKill = process.kill; const realChildKill = child.kill
  const procCalls = []; const childCalls = []
  process.kill = (...a) => { procCalls.push(a); return true }
  child.kill = (...a) => { childCalls.push(a); return false }
  try { cleanupOwn(child) } finally { process.kill = realProcKill; child.kill = realChildKill }
  assert.deepEqual(procCalls, [], `process.kill 이 불림: ${JSON.stringify(procCalls)}`)
  assert.deepEqual(childCalls, [], `child.kill 이 불림: ${JSON.stringify(childCalls)}`)
})

test('대조 ②: 살아 있는 자식을 넘기면 그 자식이 끝난다', async () => {
  const cleanupOwn = await load()
  const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)'], { stdio: 'ignore' })
  try {
    await new Promise((r) => setTimeout(r, 200))
    assert.equal(child.exitCode, null)
    const done = new Promise((r) => child.once('exit', r))
    cleanupOwn(child)
    await Promise.race([done, new Promise((_, rej) => setTimeout(() => rej(new Error('자식이 안 끝남')), 5000))])
    assert.ok(child.exitCode !== null || child.signalCode !== null)
  } finally { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL') }
})

for (const f of ['m12-audit-orphan-late-owned', 'm12-8-orphan-only-descendants', 'm12-audit2-orphan-marker']) {
  test(`③ tests/${f} 가 killOwn 을 가져오지 않는다 (파일 있을 때만)`, (t) => {
    const p = path.join(root, 'tests', `${f}.test.mjs`)
    if (!fs.existsSync(p)) return t.skip('파일 없음: 주인 결정으로 지워짐')
    const src = fs.readFileSync(p, 'utf8')
    assert.equal(/\bkillOwn\b/.test(src), false, `${f} 가 아직 killOwn 을 씀`)
  })
}
