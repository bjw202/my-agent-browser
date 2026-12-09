// M11-7 must 3 재현 (조정자 판정 A, 가짜 탭 — 실제 앱 대조는 app-must3-4-10.test.mjs):
// prompt 글 넣기(`dialog accept <글>`)는 prompt 가 뜨기 직전 탐침이 비밀번호 칸 0·로그인 사이트 아님으로 읽힌 탭에서만 허용한다.
// 그 밖(탐침 실패·모름 포함)은 수락(기본값)·거절만. 글 넣기도 탭 독점 안에서 엔진 직전 한 자리 확인을 거친다.
// 지금 실패해야 함:
//   (가) strictOf=false, passwordInfo=null(탐침 실패), dialogOf=prompt 인 탭에서 `dialog accept <합성 일반 글>` 이 거절돼야 한다 → 지금은 handleDialog 에 글이 간다.
//   (나) 처음 확인은 통과한 뒤 넣기 직전(loginBegin 안)에 strictOf 가 true 가 되면 글 넣기 0회여야 한다 → 지금은 처음 판정만 본다.
//   (다) 앞 일(느린 snapshot)이 탭 독점을 쥔 사이 온 글 넣기는 그 일이 끝난 뒤에야 handleDialog 에 닿아야 한다(탭 독점 안) → 지금은 곧바로 닿는다.
//        (고침이 글을 거절로 막으면 이 줄은 글이 안 가므로 통과: 못 재는 부분은 보고에 적는다.)
// 지금도 통과해야 함(대조): 탐침 실패여도 글 없는 `dialog accept`(기본값 수락)·`dialog dismiss` 는 그대로 됨, 탐침이 비밀번호 칸 0 으로 읽히면 글 허용.
import assert from 'node:assert/strict'
import test from 'node:test'
import { makeFake, sleep } from './m11-7-fake.mjs'

const TEXT = '합성일반글-m117' // 비밀값 아님
const PROMPT = { type: 'prompt', message: '이름?', defaultPrompt: '기본' }
const ZERO = { count: 0, focused: false, values: [], frames: false }

function fake({ info = null, flipOnLogin = false, engineDelay = 0 } = {}) {
  const st = { strict: false, dialog: PROMPT, handled: [] }
  const f = makeFake({
    dialogOf: () => st.dialog,
    strictOf: () => st.strict,
    passwordInfo: async () => info,
    loginBegin: async () => { if (flipOnLogin) st.strict = true; return null },
    loginCheck: async () => null,
    handleDialog: async (_id, accept, text) => { st.handled.push({ accept, text, at: Date.now() }); st.dialog = null; return true },
  }, async (args) => { if (engineDelay) await sleep(engineDelay); return { success: true, data: { origin: 'http://127.0.0.1:9/', snapshot: '- heading "x" [ref=e1]', refs: {} } } })
  return { ...f, st }
}
const withText = (st) => st.handled.filter((h) => h.text !== undefined)

test('대조: 탐침이 실패(null)여도 글 없는 dialog accept(기본값 수락)와 dismiss 는 된다', async () => {
  for (const sub of ['accept', 'dismiss']) {
    const { run, st } = fake({ info: null })
    const r = await run(['dialog', sub])
    assert.equal(r.ok, true, JSON.stringify(r))
    assert.equal(st.handled.length, 1)
    assert.equal(st.handled[0].text, undefined)
    assert.equal(st.handled[0].accept, sub === 'accept')
  }
})
test('대조: 탐침이 비밀번호 칸 0 으로 읽힌 탭에서는 글을 넣어 수락한다', async () => {
  const { run, st } = fake({ info: ZERO })
  const r = await run(['dialog', 'accept', TEXT])
  console.log(`  [사실:탐침 0] ok=${r.ok} code=${r.code} 글 넘김 ${withText(st).length}회`)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(withText(st).length, 1)
})
test('(가) 탐침 실패(passwordInfo=null)·strictOf=false 인 prompt 탭의 글 넣기는 거절되고 쪽에 글이 가지 않는다', async () => {
  const { run, st } = fake({ info: null })
  const r = await run(['dialog', 'accept', TEXT])
  console.log(`  [사실:탐침 실패] ok=${r.ok} code=${r.code} 글 넘김 ${withText(st).length}회`)
  assert.equal(r.ok, false, '탐침 실패 탭에서 prompt 글 넣기가 받아들여짐')
  assert.ok(typeof r.code === 'string' && r.code.length > 0)
  assert.equal(withText(st).length, 0, 'handleDialog 에 글이 넘어감')
  assert.ok(!JSON.stringify(r).includes(TEXT), '답에 넣은 글이 있음')
})
test('(나) 넣기 직전에 strictOf 가 true 로 바뀌면 글 넣기 0회', async () => {
  const { run, st } = fake({ info: ZERO, flipOnLogin: true })
  const r = await run(['dialog', 'accept', TEXT])
  console.log(`  [사실:직전 엄격 전환] ok=${r.ok} code=${r.code} 글 넘김 ${withText(st).length}회`)
  assert.equal(withText(st).length, 0, '엄격으로 바뀐 탭에 글이 넘어감')
  assert.equal(r.ok, false)
})
test('(다) 탭 독점을 쥔 앞 일이 끝나기 전에는 글 넣기가 handleDialog 에 닿지 않는다', async () => {
  const { run, st, log } = fake({ info: ZERO, engineDelay: 400 })
  st.dialog = null // snapshot 은 대화 상자가 없을 때 시작한다
  const holder = run(['snapshot'])
  await sleep(80) // 독점 snapshot 이 엔진에서 도는 중
  assert.equal(log.length >= 1, true, '시험 쪽 문제: 앞 snapshot 이 엔진에 가 있어야 함')
  const engineStart = Date.now()
  st.dialog = PROMPT
  const accept = run(['dialog', 'accept', TEXT])
  await Promise.all([holder, accept])
  const t = withText(st)[0]
  console.log(`  [사실:독점] 글 넘김 ${withText(st).length}회, 앞 일 시작 뒤 ${t ? t.at - engineStart : '(안 감)'}ms 에 닿음`)
  assert.ok(withText(st).length === 0 || t.at - engineStart >= 300, `앞 일이 도는 중(400ms)에 글이 닿음: ${t && t.at - engineStart}ms`)
})
