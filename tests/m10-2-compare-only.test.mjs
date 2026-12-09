// M10-2-fix: compare.mjs 의 --only 범위 꼴(T14-T16)과 T16 판정(줄 구조 + 보낸 명령 기록). 확인 재현(.rail/check/M10-2/compare-only-range.test.mjs)과 같은 것을 본다.
// 앱은 띄우지 않는다: 임시 MAB_HOME(앱 없음)으로 부르면 과제는 실패 줄로 찍히되 고르기·표는 그대로 나온다. 주인의 진짜 앱에는 닿지 않는다.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { checkEditClick, editRefsInOrder, expandOnly, htmlRowIndexOf } from '../scripts/tasks.mjs'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-cmp-'))
const compare = (...args) =>
  spawnSync(process.execPath, ['scripts/compare.mjs', ...args, '--tools', 'mab'], { encoding: 'utf8', env: { ...process.env, MAB_HOME: home, MAB_QUIET: '1' }, timeout: 120_000 })

test('compare --only T14-T16 은 T14,T15,T16 세 과제를 고른다(빈 0/0 성공 금지)', () => {
  const r = compare('--only', 'T14-T16')
  assert.match(r.stdout, /\| T14 \|/)
  assert.match(r.stdout, /\| T15 \|/)
  assert.match(r.stdout, /\| T16 \|/)
  assert.doesNotMatch(r.stdout, /\| T1 \|/)
})

test('범위 꼴이 비거나 틀리면(거꾸로·없는 과제·엉뚱한 글) 종료 코드가 0 이 아니다', () => {
  for (const bad of ['T99-T98', 'T98-T99', 'T99', 'T14-', 'abc']) {
    const r = compare('--only', bad)
    assert.notEqual(r.status, 0, `--only ${bad}`)
    assert.doesNotMatch(r.stdout, /\| 합 \|/, `--only ${bad} 가 표를 냄`)
  }
})

test('expandOnly: 쉼표·범위·섞기', () => {
  assert.deepEqual(expandOnly('T14-T16'), ['T14', 'T15', 'T16'])
  assert.deepEqual(expandOnly('T6,T8,T14-T15'), ['T6', 'T8', 'T14', 'T15'])
  assert.throws(() => expandOnly('T16-T14'))
  assert.throws(() => expandOnly('x'))
})

const html = [0, 1, 2, 3, 4, 5].map((i) => `<tr><td>Iuvaret${i}</td><td>A</td><td><a href='#edit'>edit</a><a href='#delete'>delete</a></td></tr>`).join('')
const snap = [0, 1, 2, 3, 4, 5].map((i) => `- cell "Iuvaret${i}" [ref=e${10 + i * 3}]\n- link "edit" [ref=e${11 + i * 3}]\n- link "delete" [ref=e${12 + i * 3}]`).join('\n')

test('T16 판정: 쪽 html 로 센 줄 번호의 edit 만 맞다(다른 줄 edit·delete·버튼 id 선택자는 틀림)', () => {
  const refs = editRefsInOrder(snap)
  assert.equal(htmlRowIndexOf(html, 'Iuvaret4'), 4)
  assert.equal(refs[4], 'e23')
  assert.equal(checkEditClick({ html, editRefs: refs, clickedRef: 'e23', sentClicks: ['@e23'] }), null)
  assert.match(checkEditClick({ html, editRefs: refs, clickedRef: 'e20', sentClicks: ['@e20'] }), /≠/) // 3번째 줄 edit
  assert.match(checkEditClick({ html, editRefs: refs, clickedRef: 'e23', sentClicks: ['#edit'] }) ?? '', /click 인자/)
  assert.match(checkEditClick({ html, editRefs: refs, clickedRef: 'e23', sentClicks: [] }) ?? '', /click 인자/)
  assert.match(checkEditClick({ html: '<tr><td>x</td></tr>', editRefs: refs, clickedRef: 'e23', sentClicks: ['@e23'] }) ?? '', /못 찾음/)
})
