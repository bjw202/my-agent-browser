// M11-7 must 5 재현 (가짜 드라이버, 공개 사이트·앱 없음): scripts/tasks.mjs 의 과제 T7 실행 요약 줄에 prompt 로 넣은 시험 글 리터럴이 나오면 안 된다.
// 시험 글 리터럴은 시험 파일에 베끼지 않고 T7 소스(`'dialog', 'accept', '<글>'`)에서 꺼낸다. T7 을 runAll 로 가짜 드라이버(쪽 안 결과 글을 흉내)에 돌려, 실행 요약(log 로 나가는 줄 전부)에서 그 글이 몇 번 나오는지 센다.
// 지금 실패해야 함: 요약의 note 가 seen 결과 글을 그대로 잇는다 → 실행 1회에 1번(--runs 3 이면 3번).
// 지금도 통과해야 함(대조): T7 이 가짜 드라이버에서 성공으로 돈다(실행 요약 줄이 나옴), 요약에 prompt 와 무관한 결과 글(alert 성공 글)은 그대로 있다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { TASKS, runAll } from '../../../scripts/tasks.mjs'

const src = fs.readFileSync(path.join(import.meta.dirname, '../../../scripts/tasks.mjs'), 'utf8')
const m = /async T7\(d\)[\s\S]*?'dialog', 'accept', '([^']+)'/.exec(src)
const LITERAL = m?.[1]

function fakeDriver() {
  const st = { pending: null, result: '', typed: null }
  return {
    newPage: async () => 'p1',
    closePage: async () => {},
    run: async (_p, args) => {
      const [a, b, c] = args
      if (a === 'click') {
        st.pending = /jsAlert/.test(b) ? 'alert' : /jsConfirm/.test(b) ? 'confirm' : 'prompt'
        return { receipt: { dialog: { type: st.pending, message: st.pending === 'alert' ? 'I am a JS Alert' : 'x' } } }
      }
      if (a === 'dialog') {
        if (b === 'accept') st.result = st.pending === 'alert' ? 'You successfully clicked an alert' : st.pending === 'confirm' ? 'You clicked: Ok' : `You entered: ${c ?? ''}`
        if (b === 'dismiss') st.result = 'You clicked: Cancel'
        return {}
      }
      if (a === 'get' && b === 'title') throw new Error('탭 p1 에 대화 상자가 떠 있습니다')
      if (a === 'get' && b === 'text') return { text: st.result }
      return {}
    },
  }
}
async function summary(runs) {
  const lines = []
  const tally = await runAll(fakeDriver(), { runs, shotDir: '/tmp', only: ['T7'], log: (l) => lines.push(String(l)) })
  return { lines, tally }
}
const occ = (hay, needle) => hay.split(needle).length - 1

test('시험 쪽 전제: T7 소스에서 prompt 시험 글을 꺼냈다', () => {
  assert.ok(typeof LITERAL === 'string' && LITERAL.length >= 4, '리터럴을 못 찾음')
  assert.ok('T7' in TASKS)
})
test('대조: T7 이 가짜 드라이버에서 성공으로 돌고 요약에 alert 결과 글이 그대로 있다', async () => {
  const { lines, tally } = await summary(1)
  assert.match(lines.join('\n'), /회차 1 T7 성공/, lines.join('\n').slice(0, 300))
  assert.match(lines.join('\n'), /You successfully clicked an alert/)
  assert.equal(tally.ok, 1)
})
for (const runs of [1, 3]) {
  test(`T7 실행 요약(--runs ${runs} 꼴)에 prompt 시험 글 리터럴이 0회`, async () => {
    const { lines } = await summary(runs)
    const n = occ(lines.join('\n'), LITERAL)
    console.log(`  [사실:runs ${runs}] 요약 ${lines.length}줄 · 시험 글 리터럴 ${n}회`)
    assert.ok(lines.length >= runs, '시험 쪽 문제: 요약 줄이 나와야 함')
    assert.equal(n, 0)
  })
}
