// M12 감사3b #F — 되찾기의 "주인 없음"(오래 조용함) 길은 이번 판에서 끈다(#6). 주인 결정 2026-12-10. 남기는 것: `space finish --keep` 한 탭의 "끝냄" 길.
// 지금 실패해야 함: ① reclaimable 에 reason '주인 없음' 이 뜬다 ② reclaim([공간 id]) 가 받아진다 ③ spaces.mjs 가 idle·abandoned 이름을 내보낸다 ④ 규칙 파일·PLAN.md S14 줄에 '주인 없음' 이 있고 NEXT.md 에 '주인 없음 되찾기' 항목이 없다.
// 지금도 통과해야 함(대조): 끝냄 길(finish --keep → '끝냄' 목록·reclaim 받기), `mab skill` 출력에 '주인 없음' 없음·`space reclaim` 안내 줄 있음.
// 진짜 Spaces·TabManager(가짜 전자 뷰, 창 없음). `mab skill` 은 임시 MAB_HOME(앱 꺼짐).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { root, tmp } from './lib.mjs'
import { mk, sleep } from './real-tabs.mjs'

process.env.MAB_SPACE_IDLE_MS = '1'
async function setup() {
  const { tabs, spaces } = await mk()
  const a = await spaces.create({ name: 'A', url: 'about:blank' })
  const t2 = await tabs.create({ url: 'about:blank', owner: 'A', space: a.space, openedBy: 'agent' })
  const b = await spaces.create({ name: 'B', url: 'about:blank' })
  await sleep(50)
  return { tabs, spaces, a: a.space, t1: a.tab, t2: t2.id, b: b.space }
}

test('① 에이전트 탭 둘 든 공간을 유휴 한도(1ms)보다 오래 두어도 되찾기 목록에 "주인 없음" 이 없고 목록이 비었다', async () => {
  const { spaces } = await setup()
  const list = spaces.reclaimable()
  assert.deepEqual(list.filter((c) => c.reason === '주인 없음'), [], JSON.stringify(list))
  assert.deepEqual(list, [])
})
test('① 사람 차례가 열렸다 조회 없이 닫힌 탭(감사2 #8 꼴)이 있어도 0', async () => {
  const { tabs, spaces, t1 } = await setup()
  tabs.humanHandoff(t1, ''); await tabs.close(t1); await sleep(50)
  assert.deepEqual(spaces.reclaimable(), [])
})
test('② reclaim([그 공간 id], 다른 공간) 은 not_reclaimable', async () => {
  const { spaces, a, b } = await setup()
  const r = spaces.reclaim([a], b)
  assert.equal(r.code, 'not_reclaimable', JSON.stringify(r))
})
test('대조: finish --keep 한 탭은 reason "끝냄" 으로 목록에 있고 reclaim 으로 받을 수 있다', async () => {
  const { spaces, a, t2, b } = await setup()
  const f = await spaces.finish(a, [t2])
  assert.deepEqual(f.kept, [t2], JSON.stringify(f))
  const list = spaces.reclaimable()
  assert.deepEqual(list.filter((c) => c.reason === '끝냄').map((c) => [c.tab, c.reason]), [[t2, '끝냄']]) // (주인 없음 줄은 ① 에서 따로 본다)
  const r = spaces.reclaim([t2], b)
  assert.deepEqual(r.tabs, [t2], JSON.stringify(r))
})

test('③ src/main/spaces.mjs 가 내보낸 이름에 "주인 없음" 길(idle·abandon)이 없다', async () => {
  const names = Object.keys(await import(path.join(root, 'src/main/spaces.mjs')))
  assert.deepEqual(names.filter((n) => /idle|abandon/i.test(n)), [], `내보낸 이름: ${names}`)
})
test('대조 ③: mab skill 출력(임시 MAB_HOME, 앱 꺼짐)에 "주인 없음" 이 없고 space reclaim 안내 줄은 있다', () => {
  const home = fs.mkdtempSync(path.join(tmp, 'h-'))
  const r = spawnSync(process.execPath, [path.join(root, 'bin/mab.mjs'), 'skill'], { env: { ...process.env, MAB_HOME: home, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, encoding: 'utf8', timeout: 30_000 })
  assert.ok(r.stdout.includes('space reclaim'), '안내 줄 없음')
  assert.equal(r.stdout.includes('주인 없음'), false)
})

test('④ 문서: PLAN.md 의 S14 장면 줄과 spaces-resident.md 에 "주인 없음" 이 없고, NEXT.md 에 "주인 없음 되찾기" 항목이 있다', () => {
  const plan = fs.readFileSync(path.join(root, 'docs/PLAN.md'), 'utf8')
  const i = plan.indexOf('### S14'); assert.ok(i >= 0)
  const rest = plan.slice(i + 5); const j = rest.search(/\n#{2,3} /)
  const s14 = plan.slice(i, j < 0 ? undefined : i + 5 + j)
  assert.equal(s14.includes('주인 없음'), false, 'PLAN.md S14 장면에 주인 없음')
  assert.equal(fs.readFileSync(path.join(root, '.claude/rules/spaces-resident.md'), 'utf8').includes('주인 없음'), false, 'spaces-resident.md 에 주인 없음')
  assert.ok(fs.readFileSync(path.join(root, 'docs/NEXT.md'), 'utf8').includes('주인 없음 되찾기'), 'NEXT.md 에 항목 없음')
})
