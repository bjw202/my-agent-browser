// M12 감사 must 9 — 시험 1(도우미)은 지금도 통과, 시험 2(부름 자리)는 지금 실패해야 함, 대조(시험 3)는 지금도 통과.
// 문제: 감독 중단 시험 두 곳(tests/m12-6-fix-orphan.test.mjs, .rail/check/M12-6/s14-orphan.test.mjs)이 orphanTargets 를 부를 때 ownedBy 를 안 넘긴다.
//       그래서 처음 자손 목록을 읽은 뒤에 뜨고 감독이 죽으며 부모를 잃은 이 시험 소유 Electron 이 고아 판정·정리에서 빠진다.
// 사실: 도우미 tests/helpers/orphan-targets.mjs 는 이미 선택 인자 ownedBy((pid)=>boolean)를 갖고 있다. 그래서 도우미 단독 시험(1)은 지금 통과한다.
//       (감사2 #7 새 설계: ownedBy 는 접두사 글 포함이 아니라 실행 표지 MAB_S14_RUN=<runId> 정확 일치 processHasRunMarker. 아래 시험 2 가 tests/ 쪽 부름을, 시험 4 가 남의 앱을 안 고르는 것을 본다)
//       실패하는 것은 부름 자리: 두 시험 파일의 orphanTargets 부름이 ownedBy 를 넘기고, 그 값이 "항상 참" 같은 빈 함수가 아니어야 한다(기대 꼴: ownedBy: (pid) => processMentions(pid, <이 시험의 임시 앱 자리>)).
//       실제 앱을 띄우는 시험이라 여기서는 소스의 부름 꼴만 본다(다른 길이 없음: 앱·신호를 쓰지 않는 조건).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const { orphanTargets } = await import(path.join(root, 'tests/helpers/orphan-targets.mjs'))
const tree = { 200: [201] }
const descendantsOf = (p) => (tree[p] ?? []).flatMap((c) => [c, ...descendantsOf(c)])
// 처음 본 자손 [201], 중단 뒤 지금 자손 [], 앱 목록에는 감독이 죽으며 부모를 잃은 이 시험 소유 202 와 남의 앱 999
const input = { supervisor: 200, kids: [201], apps: [100, 201, 202, 999], before: new Set([100]), descendantsOf: () => [] }

test('ownedBy 를 넘기면 늦게 뜬 이 시험 소유 202 가 들고 남의 앱 999 는 여전히 빠진다', () => {
  const t = orphanTargets({ ...input, ownedBy: (pid) => pid === 202 })
  assert.ok(t.includes(202), `이 시험 소유 202 가 빠짐: ${JSON.stringify(t)}`)
  assert.ok(!t.includes(999), `남의 앱 999 가 듦: ${JSON.stringify(t)}`)
  assert.ok(!t.includes(100), '시험 전에 있던 앱 100 이 듦')
})

test('두 감독 중단 시험의 orphanTargets 부름은 이 시험 소유를 가리는 ownedBy 를 넘긴다', () => {
  for (const f of ['tests/m12-6-fix-orphan.test.mjs', '.rail/check/M12-6/s14-orphan.test.mjs']) {
    const line = fs.readFileSync(path.join(root, f), 'utf8').split('\n').find((l) => l.includes('orphanTargets({'))
    assert.ok(line, `${f}: orphanTargets 부름이 없음`)
    assert.match(line, /ownedBy/, `${f}: ownedBy 를 안 넘김 → 늦게 뜬 이 시험 소유 앱이 고아 판정에서 빠짐`)
    if (f.startsWith('tests/')) assert.match(line, /processHasRunMarker/, `${f}: ownedBy 가 실행 표지를 정확히 보지 않음`)
    assert.doesNotMatch(line, /ownedBy\s*:\s*\(?\w*\)?\s*=>\s*(true|false)/, `${f}: ownedBy 가 빈 함수`)
  }
})

test('대조: ownedBy 가 없으면 지금처럼 감독 자손·처음 본 자손만 든다(202 는 빠짐)', () => {
  const t = orphanTargets(input)
  assert.deepEqual([...t].sort(), [201])
})

// 옛 "남의 앱은 건드리지 않음"의 새 꼴: 시작 시각·명령 줄·MAB_HOME 이 다 같아도 MAB_S14_RUN 표지가 없거나 다른 프로세스는 ownedBy 가 거짓이라 정리 대상이 아니다.
test('MAB_HOME 이 같아도 MAB_S14_RUN 표지가 없거나 다른 프로세스는 정리 대상에 들지 않는다(실제 자식, 내가 띄우고 내가 닫는다)', async () => {
  const { processHasRunMarker } = await import(path.join(root, 'tests/helpers/orphan-targets.mjs'))
  const runId = crypto.randomBytes(16).toString('hex')
  const home = '/tmp/mab-fake-s14-home'
  const kids = []
  const mk = (env) => { const c = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)', `MAB_HOME=${home}`], { stdio: 'ignore', env: { ...process.env, MAB_HOME: home, ...env } }); kids.push(c); return c }
  try {
    const mine = mk({ MAB_S14_RUN: runId }); const none = mk({}); const other = mk({ MAB_S14_RUN: crypto.randomBytes(16).toString('hex') }); const near = mk({ MAB_S14_RUN: `${runId}-other` })
    await new Promise((r) => setTimeout(r, 500))
    const apps = [mine, none, other, near].map((k) => k.pid)
    const t = orphanTargets({ supervisor: null, kids: [], apps, before: new Set(), descendantsOf: () => [], ownedBy: (pid) => processHasRunMarker(pid, runId) })
    assert.deepEqual(t, [mine.pid], `표지가 정확한 것만 들어야 함: ${JSON.stringify(t)}`)
  } finally { for (const k of kids) { try { k.kill('SIGKILL') } catch {} } }
})
