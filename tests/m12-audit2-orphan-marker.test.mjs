// M12 감사2 #7 — 고아 시험의 소유 확인은 실행마다 난수 표지를 정확히 본다. 주인 결정 2026-12-10.
// 새 설계: s14 start 는 실행마다 난수 표지(16바이트 이상 hex)를 만들어 state.json `runId` 에 적고 감독·앱 환경에 `MAB_S14_RUN=<runId>` 로 넣는다.
//   tests/helpers/orphan-targets.mjs 는 `hasRunMarker(psText, runId)`(ps eww 글을 공백으로 나눈 낱말 중 정확히 `MAB_S14_RUN=<runId>` 가 있을 때만 true)와
//   `processHasRunMarker(pid, runId)` 를 내보내고, 고아 시험(tests/m12-6-fix-orphan.test.mjs·.rail/check/M12-6/s14-orphan.test.mjs)의 ownedBy 가 그것을 쓴다.
// 지금 실패해야 함: 두 함수가 없어서 모든 hasRunMarker·processHasRunMarker 시험, 그리고 두 고아 시험의 ownedBy 가 processHasRunMarker 를 쓰는지.
// 지금도 통과해야 함(대조): 옛 processMentions 는 접두사만 맞아도 참(표지 뒤 `-other` 를 못 가림 — 이게 고칠 문제), 시험 환경에서 ps eww 가 자식 환경을 보여 준다.
// s14-run.mjs 의 start 가 runId 를 만드는지: 내보낸 함수가 없다(parseStartOpts 는 옵션만 읽음, start 는 앱을 띄움). 그래서 이 파일은 도우미 계약만 본다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test, { after } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const H = await import(path.join(root, 'tests/helpers/orphan-targets.mjs'))
const runId = crypto.randomBytes(16).toString('hex')
const M = `MAB_S14_RUN=${runId}`
const psLine = (...env) => `/x/Electron . ${env.join(' ')} MAB_TEST_MODE=1`

test('hasRunMarker 가 내보내져 있다', () => { assert.equal(typeof H.hasRunMarker, 'function'); assert.equal(typeof H.processHasRunMarker, 'function') })
test('hasRunMarker: 정확한 낱말이면 true', () => {
  assert.equal(H.hasRunMarker(psLine(M), runId), true)
  assert.equal(H.hasRunMarker(`${M} node x.mjs`, runId), true)
  assert.equal(H.hasRunMarker(`a b\t${M}\n`, runId), true)
})
test('hasRunMarker: 뒤에 글자가 붙거나·앞 절반뿐이거나·앞에 글자가 붙거나·다른 runId 면 false', () => {
  const other = crypto.randomBytes(16).toString('hex')
  for (const t of [`${M}x`, `${M}-other`, `MAB_S14_RUN=${runId.slice(0, 16)}`, `X${M}`, `MAB_S14_RUN=${other}`, `MAB_S14_RUN_${runId}`, `MAB_S14_RUN= ${runId}`]) assert.equal(H.hasRunMarker(psLine(t), runId), false, t)
})
test('hasRunMarker: MAB_HOME=<자리>-other 처럼 옛 접두사 꼴만 맞는 글은 false', () => {
  assert.equal(H.hasRunMarker('/x/Electron . MAB_HOME=/tmp/mab-s14-abc/home-other MAB_TEST_MODE=1', runId), false)
  assert.equal(H.hasRunMarker('', runId), false); assert.equal(H.hasRunMarker(null, runId), false)
  assert.equal(H.hasRunMarker(psLine(M), ''), false, '빈 runId 는 아무것도 맞추지 않는다')
})

// 실제 자식 둘: 둘 다 내가 띄운 node 이고 끝에 닫는다.
const kids = []
const mkKid = (envVal) => { const c = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore', env: { ...process.env, MAB_S14_RUN: envVal } }); kids.push(c); return c }
after(() => { for (const k of kids) { try { k.kill('SIGKILL') } catch {} k.unref() } }) // 내가 띄운 자식만 닫는다(안 닫으면 시험이 안 끝남)
const settle = () => new Promise((r) => setTimeout(r, 400))

test('대조: 이 시험 환경에서 ps eww 는 자식 환경을 보여 주고, 옛 processMentions 는 접두사만 맞아도 참이다', async () => {
  const exact = mkKid(runId); const near = mkKid(`${runId}-other`); await settle()
  assert.equal(H.processMentions(exact.pid, M), true, 'ps eww 가 자식 환경을 못 보여 줌(이 시험을 믿을 수 없음)')
  assert.equal(H.processMentions(near.pid, M), true, '옛 방식은 -other 도 맞다고 함(고칠 문제)')
})
test('processHasRunMarker: 정확한 표지 자식만 true, 뒤에 -other 가 붙은 자식은 false', async () => {
  assert.equal(typeof H.processHasRunMarker, 'function')
  const exact = mkKid(runId); const near = mkKid(`${runId}-other`); const none = mkKid('zzz'); await settle()
  assert.equal(H.processHasRunMarker(exact.pid, runId), true)
  assert.equal(H.processHasRunMarker(near.pid, runId), false)
  assert.equal(H.processHasRunMarker(none.pid, runId), false)
  assert.equal(H.processHasRunMarker(999999999, runId), false, '없는 pid')
})
test('두 고아 시험의 ownedBy 는 processHasRunMarker 를 쓴다(접두사 글 포함 processMentions 가 아님)', () => {
  // 거울 .rail/check/M12-6/s14-orphan.test.mjs 는 시험 잠금 훅 때문에 리더가 따로 옮긴다(잠긴 재현 c-orphan-marker 가 그쪽을 본다)
  for (const f of ['tests/m12-6-fix-orphan.test.mjs']) {
    const lines = fs.readFileSync(path.join(root, f), 'utf8').split('\n').filter((l) => l.includes('orphanTargets({'))
    assert.ok(lines.length >= 1, `${f}: orphanTargets 부름이 없음`)
    for (const l of lines) { assert.match(l, /processHasRunMarker/, `${f}: ownedBy 가 표지를 정확히 보지 않음`); assert.doesNotMatch(l, /ownedBy[^,}]*processMentions/, `${f}: 옛 processMentions 를 씀`) }
  }
})
