// M12-8 b / M12-7 리뷰 must 10 — 지금 실패해야 함(도우미가 아직 없어 불러오지 못함). 대조도 같은 까닭으로 지금은 못 돈다.
// 문제: tests/m12-6-fix-orphan.test.mjs:24–35,71–75 와 .rail/check/M12-6/s14-orphan.test.mjs:30–35 는
//       "시험 전에 없던 같은 바이너리 Electron 은 모두 내가 띄운 것" 으로 보고 finally 에서 종료한다. 시험 도중 다른 쪽(주인·다른 작업자)이 띄운 앱도 죽는다.
// 사실: 정리 규칙이 두 시험 파일 안 인라인 코드라 따로 부를 수 없다(내보낸 함수 없음). 흉내 단언은 쓰지 않았다.
// 고칠 작업자가 만들 것(이 시험이 기대하는 꼴):
//   파일  tests/helpers/orphan-targets.mjs  (두 시험 파일이 모두 이것을 불러 쓴다)
//   함수  export function orphanTargets({ supervisor, kids, apps, before, descendantsOf })  → number[]
//     supervisor    감독 pid (없을 수 있음: null)
//     kids          감독의 자손으로 이미 본 pid 들
//     apps          지금 pgrep 한 Electron 본체 pid 들
//     before        시험 전에 있던 Electron pid 집합(Set)
//     descendantsOf (pid) => number[]   그 pid 의 자손(pgrep -P 를 재귀로 부르는 대역을 시험이 넣는다)
//   규칙  결과 = kids ∪ { a ∈ apps : a ∉ before 이고 a 가 supervisor 의 자손(또는 kids 에 든 것)일 때만 }. 감독의 자손도 아닌 새 Electron 은 넣지 않는다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const helperPath = path.join(root, 'tests/helpers/orphan-targets.mjs')
const load = async () => {
  assert.ok(fs.existsSync(helperPath), `정리 대상 도우미가 없음(${path.relative(root, helperPath)}): export orphanTargets({ supervisor, kids, apps, before, descendantsOf }) 필요`)
  const m = await import(helperPath)
  assert.equal(typeof m.orphanTargets, 'function')
  return m.orphanTargets
}

// 가짜 프로세스 나무: 감독 200 → 앱 201 → 자식 202. 100 은 시험 전에 있던 앱, 999 는 감독과 무관하게 시험 도중 새로 뜬 다른 앱.
const tree = { 200: [201], 201: [202] }
const descendantsOf = (p) => (tree[p] ?? []).flatMap((c) => [c, ...descendantsOf(c)])

test('감독의 자손도 아니고 처음 목록에도 없는 두 번째 Electron(999)은 정리 대상에 들지 않는다', async () => {
  const orphanTargets = await load()
  const t = orphanTargets({ supervisor: 200, kids: [201, 202], apps: [100, 201, 999], before: new Set([100]), descendantsOf })
  assert.ok(!t.includes(999), `남의 앱 999 가 정리 대상에 듦: ${JSON.stringify(t)}`)
  assert.ok(!t.includes(100), '시험 전에 있던 앱 100 이 정리 대상에 듦')
})

test('대조: 감독이 띄운 앱(자손)은 정리 대상에 든다 — 감독 목록에 늦게 잡힌 새 자손도 포함', async () => {
  const orphanTargets = await load()
  const t = orphanTargets({ supervisor: 200, kids: [201], apps: [100, 201, 202], before: new Set([100]), descendantsOf })
  assert.ok(t.includes(201) && t.includes(202), JSON.stringify(t))
})
