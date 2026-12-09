// M12 감사 must 5 — 시험 1·2·3 은 지금 실패해야 함, 대조(시험 4)는 지금도 통과.
// 문제: 변환기(transformTopLevel)가 (가) 다른 함수 범위 var(if 블록 안 var 뒤 await)를 놓치고, (나) 레이블 블록 안 let 을 전역으로 올리며, (다) for 머리의 문자열 속 쉼표를 이름 구분으로 읽어 선언 안 한 이름을 전역에 만든다.
// 방식: 진짜 상주 실행(실제 변환 함수 + async VM 감싸개)에 가짜 앱 서버를 붙여 두 호출을 보낸다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { isUp, startApp } from './helpers/m12-audit-fake.mjs'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync('/tmp/b5a-')
process.env.MAB_HOME = home
delete process.env.AGENT_BROWSER_CDP
const { runResident } = await import(path.join(root, 'src/cli/resident.mjs'))
const cap = () => { const o = { s: '', write(x) { o.s += x } }; return o }
const run = async (p) => { const out = cap(); const err = cap(); const code = await runResident(p, { out, err }); return { code, out: out.s, err: err.s } }
let app
const names = []
test.before(async () => { app = await startApp({ home, spaces: ['sp1'] }) })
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

test('(가) if 블록 안 var 뒤 await 가 있어도 그 var 는 다음 호출에 있다', { timeout: 30_000 }, async () => {
  const b = await twoCalls('vi', 'if (true) { var x1 = 5; await 0 }', 'typeof x1')
  assert.equal(b.out, 'number\n', `typeof x1 = ${JSON.stringify(b.out)} ${b.err}`)
})

test('(나) 레이블 블록 안 let 은 블록 범위 그대로라 다음 호출에 없다', { timeout: 30_000 }, async () => {
  const b = await twoCalls('vl', 'lbl: { let y1 = 1; await 0 }', 'typeof y1')
  assert.equal(b.out, 'undefined\n', `typeof y1 = ${JSON.stringify(b.out)} ${b.err}`)
})

test('(다) for 머리에서 쉼표가 든 문자열 하나로 초기화해도 선언 안 한 이름이 전역에 생기지 않는다', { timeout: 30_000 }, async () => {
  const b = await twoCalls('vf', "for (var s1 = 'a,zzq'; false;) {} await 0", "'zzq' in globalThis")
  assert.equal(b.out, 'false\n', `'zzq' in globalThis = ${JSON.stringify(b.out)} ${b.err}`)
})

test('대조: 맨 위 var 와 for (var …) 는 다음 호출로 이어진다(M12-8 대로)', { timeout: 30_000 }, async () => {
  const a = await twoCalls('vt', 'var a1 = 1; await 0', 'typeof a1')
  assert.equal(a.out, 'number\n', a.err)
  const b = await twoCalls('vu', 'for (var i1 = 0; i1 < 2; i1++) {} await 0', 'typeof i1')
  assert.equal(b.out, 'number\n', b.err)
})
