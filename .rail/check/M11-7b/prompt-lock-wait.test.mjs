// M11-7b 재현 (조정자 판정 2026-12-09, 가짜 탭·가짜 엔진 — 앱·운영체제 창 없음):
// `dialog accept <글>` 은 탭 독점을 800ms 까지 기다린다. 못 잡았을 때 자물쇠 없이 재확인만 하고 넣는 길은
// "그 prompt 가 지금 떠 있고, 자물쇠를 쥔 것이 바로 그 prompt 를 연 명령"일 때만 연다. 그 밖의 까닭이면 거절한다.
// 겉 동작만 본다: 누가 자물쇠를 쥐었나 → handleDialog 에 글이 간 횟수·답.
// 지금 실패해야 함:
//   (1) prompt 를 열지 않은 다른 명령(느린 snapshot)이 독점을 800ms 넘게 쥔 사이 prompt 가 떠 있을 때 글 넣기 → 지금은 800ms 뒤 자물쇠 없이 글이 들어간다.
//   (2a) prompt 를 연 명령이 쥔 사이 그 prompt 가 닫히면(dialogOf=null) 글 넣기 0회·거절이어야 한다 → 지금은 재확인 없이 handleDialog 로 간다.
//   (2b) 같은 상황에서 다른 대화 상자(alert)로 바뀐 경우도 글 넣기 0회·거절.
// 지금도 통과해야 함(대조):
//   (3a) prompt 를 연 명령이 쥐고 prompt 가 떠 있으면 800ms 뒤 글이 한 번 들어간다.
//   (3b) 자물쇠가 비어 있으면 곧바로 독점 안에서 글이 한 번 들어간다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { makeFake, sleep } from '../M11-7/fake.mjs'

const TEXT = '합성일반글-m117b' // 비밀값 아님
const PROMPT = { type: 'prompt', message: '이름?', defaultPrompt: '기본' }
const ALERT = { type: 'alert', message: '다른 것' }
const ZERO = { count: 0, focused: false, values: [], frames: false }
const HOLD = 1800 // 800ms 대기보다 충분히 긴 점유

// opens: true 면 점유 명령(click)이 엔진 안에서 prompt 를 띄운다. false 면 점유 명령(snapshot)은 prompt 와 무관하고 prompt 는 바깥에서 뜬다.
function fake() {
  const st = { dialog: null, handled: [] }
  const f = makeFake({
    dialogOf: () => st.dialog, strictOf: () => false, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null,
    handleDialog: async (_id, accept, text) => { st.handled.push({ accept, text, at: Date.now() }); st.dialog = null; return true },
  }, async (args) => {
    if (args[0] === 'click') st.dialog = PROMPT // 이 명령이 prompt 를 연다
    if (args[0] === 'click' || args[0] === 'snapshot') await sleep(HOLD)
    return { success: true, data: { origin: 'http://127.0.0.1:9/', snapshot: '- heading "x" [ref=e1]', refs: {} } }
  })
  return { ...f, st }
}
const withText = (st) => st.handled.filter((h) => h.text !== undefined)
const report = (tag, r, st, ms) => console.log(`  [사실:${tag}] ok=${r.ok} code=${r.code} 글 넘김 ${withText(st).length}회 (${ms}ms)`)

test('(1) 다른 명령이 독점을 800ms 넘게 쥔 채 prompt 가 떠 있으면 글 넣기는 거절·넣기 0회', async () => {
  const { run, st } = fake()
  const holder = run(['snapshot']) // prompt 를 열지 않은 명령
  await sleep(100)
  st.dialog = PROMPT // 바깥(쪽 자체 스크립트 등)에서 뜸
  const t0 = Date.now()
  const r = await run(['dialog', 'accept', TEXT])
  report('남의 점유', r, st, Date.now() - t0)
  assert.equal(r.ok, false, '남이 쥔 독점을 못 잡았는데 글이 받아들여짐')
  assert.ok(typeof r.code === 'string' && r.code.length > 0)
  assert.equal(withText(st).length, 0, 'handleDialog 에 글이 넘어감')
  assert.ok(!JSON.stringify(r).includes(TEXT), '답에 넣은 글이 있음')
  await holder.catch(() => {})
})

for (const [name, after] of [['2a prompt 가 닫힘(dialogOf=null)', null], ['2b 다른 대화 상자(alert)로 바뀜', ALERT]]) {
  test(`(${name}) prompt 를 연 명령이 쥐는 사이 달라지면 글 넣기 0회·거절`, async () => {
    const { run, st } = fake()
    const opener = run(['click', '@e1']) // prompt 를 연 명령이 독점을 쥔다
    await sleep(150)
    assert.equal(st.dialog, PROMPT, '시험 쪽 문제: click 이 prompt 를 띄워야 함')
    const t0 = Date.now()
    const acc = run(['dialog', 'accept', TEXT])
    await sleep(300)
    st.dialog = after // 기다리는 사이 바뀜
    const r = await acc
    report(name, r, st, Date.now() - t0)
    assert.equal(withText(st).length, 0, '달라진 대화 상자에 글이 넘어감')
    assert.equal(r.ok, false)
    await opener.catch(() => {})
  })
}

test('대조 (3a) prompt 를 연 명령이 쥐고 prompt 가 그대로 떠 있으면 글이 한 번 들어간다', async () => {
  const { run, st } = fake()
  const opener = run(['click', '@e1'])
  await sleep(150)
  const t0 = Date.now()
  const r = await run(['dialog', 'accept', TEXT])
  report('연 명령이 쥠', r, st, Date.now() - t0)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(withText(st).length, 1)
  assert.equal(withText(st)[0].text, TEXT)
  await opener.catch(() => {})
})

test('대조 (3b) 자물쇠가 비어 있으면 곧바로 글이 한 번 들어간다', async () => {
  const { run, st } = fake()
  st.dialog = PROMPT
  const t0 = Date.now()
  const r = await run(['dialog', 'accept', TEXT])
  report('빈 자물쇠', r, st, Date.now() - t0)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(withText(st).length, 1)
  assert.ok(Date.now() - t0 < 700, '빈 자물쇠인데 오래 걸림')
})
