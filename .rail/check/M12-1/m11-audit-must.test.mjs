// M12-1 재현 (M11 레일 감사 must 3건, 가짜 탭·가짜 엔진 — 앱·운영체제 창 없음). 제품 코드는 고치지 않는다.
// must 1 (pick 이 기다리는 사이 손으로 넘긴 사람 차례 handoff 를 놓침)
//   지금 실패해야 함: chooserWait 가 평범한 고르기 신호를 돌려주기 전에 humanTurnOf 가 {reason:'handoff'} 가 되면 human_turn·chooserFill 0회여야 하나 지금은 성공·1회.
//   지금도 통과해야 함(대조): 바뀐 것이 없으면 chooserFill 1회·성공.
// must 2 (dialog accept <글> 이 확인한 대화 상자와 글 넣는 순간의 상자가 다름)
//   (가) 정상 독점 길(chooserBegin 대기 중·독점 대기 중 상자가 바뀜) — 지금 실패해야 함: handleDialog 0회·거절이어야 하나 지금은 둘째 상자에 1회.
//   (나) 800ms 예외 길(prompt 를 연 명령이 자물쇠를 쥔 채 상자가 바뀜) — 지금 결과는 실행 출력의 [사실:…] 줄에 그대로 적는다(이미 통과일 수 있음).
//   지금도 통과해야 함(대조): 상자가 안 바뀌면 두 길 모두 글 1회.
// must 3 (화면 밖 재시도의 scrollintoview·다시 click 이 파일 고르기 가로채기 밖)
//   지금 실패해야 함: 재시도 scrollintoview 시점 가로채기 켜짐이어야 하나 지금은 꺼짐.
//   지금도 통과해야 함(대조): 첫 click 시점은 켜짐.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { makeFake, sleep } from '../M11-7/fake.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm121-'))
fs.writeFileSync(path.join(dir, 'a.txt'), 'x')
test.after(() => fs.rmSync(dir, { recursive: true, force: true }))

// ───── must 1
function pickFake(flip) {
  const st = { turn: null, fills: [], waits: 0 }
  const f = makeFake({
    strictOf: () => false, humanTurnOf: () => st.turn, docGenOf: () => 1, mainDocGenOf: () => 1,
    chooserBegin: async () => ({ mark: 0 }), chooserEnd: async () => [],
    chooserWait: async () => { st.waits++; flip?.(st); return { backendNodeId: 7, mode: 'selectSingle' } },
    chooserFill: async (_id, ev, files) => (st.fills.push([ev.backendNodeId, files]), true),
  })
  return { ...f, st }
}
test('must1 대조: 바뀐 것이 없으면 pick 은 chooserFill 1회로 성공한다', async () => {
  const { run, st } = pickFake(null)
  const r = await run(['pick', '#b', 'a.txt'], dir)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(st.fills.length, 1)
})
test('must1 고르기 기다리는 사이 손으로 넘긴 사람 차례(handoff)가 생기면 human_turn·chooserFill 0회', async () => {
  const { run, st } = pickFake((s) => { s.turn = { reason: 'handoff' } })
  const r = await run(['pick', '#b', 'a.txt'], dir)
  console.log(`  [사실:must1] 기다림 ${st.waits}번 · ok=${r.ok} code=${r.code} · chooserFill ${st.fills.length}회`)
  assert.equal(st.waits, 1, '시험 쪽 문제: chooserWait 까지 가야 함')
  assert.equal(r.ok, false, '넘겨진 탭에 파일이 들어가 성공으로 답함')
  assert.equal(r.code, 'human_turn')
  assert.equal(st.fills.length, 0, '넘겨진 탭에 파일이 들어감')
})

// ───── must 2
const TEXT = '합성일반글-m121' // 비밀값 아님
const P1 = { type: 'prompt', message: '이름?', defaultPrompt: '기본' }
const P2 = { type: 'prompt', message: '다른 이름?', defaultPrompt: '다른기본' } // 같은 문서에서 뜬 둘째 상자
const ZERO = { count: 0, focused: false, values: [], frames: false }
const OK = { success: true, data: { origin: 'http://127.0.0.1:9/', snapshot: '- heading "x" [ref=e1]', refs: {} } }

function dlgFake({ gate = null, holdMs = 0, opens = false } = {}) {
  const st = { dialog: null, handled: [] }
  const over = {
    dialogOf: () => st.dialog, strictOf: () => false, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null,
    handleDialog: async (_id, accept, text) => { st.handled.push({ accept, text, dialog: st.dialog }); st.dialog = null; return true },
  }
  if (gate) { over.chooserBegin = async () => { await gate(st); return { mark: 0 } }; over.chooserEnd = async () => [] }
  const f = makeFake(over, async (args) => {
    if (args[0] === 'click' && opens) st.dialog = P1
    if (args[0] === 'click' || args[0] === 'snapshot') await sleep(holdMs)
    return OK
  })
  return { ...f, st }
}
const withText = (st) => st.handled.filter((h) => h.text !== undefined)
const say = (tag, r, st) => console.log(`  [사실:${tag}] ok=${r.ok} code=${r.code} 글 넘김 ${withText(st).length}회 (둘째 상자에 ${withText(st).filter((h) => h.dialog === P2).length}회)`)

test('must2 대조(가): 상자가 안 바뀌면 정상 독점 길에서 글 1회', async () => {
  const { run, st } = dlgFake({ gate: async () => { await sleep(150) } })
  st.dialog = P1
  const r = await run(['dialog', 'accept', TEXT])
  say('가-대조', r, st)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(withText(st).length, 1)
})
test('must2 (가-1) 정상 길: chooserBegin 을 기다리는 사이 상자가 바뀌면 handleDialog 0회·거절', async () => {
  const { run, st } = dlgFake({ gate: async (s) => { await sleep(150); s.dialog = P2 } })
  st.dialog = P1
  const r = await run(['dialog', 'accept', TEXT])
  say('가-1 chooserBegin 대기', r, st)
  assert.equal(withText(st).length, 0, '확인하지 않은 둘째 상자에 글이 넘어감')
  assert.equal(r.ok, false)
  assert.ok(!JSON.stringify(r).includes(TEXT), '답에 넣은 글이 있음')
})
test('must2 (가-2) 정상 길: 남이 쥔 독점(800ms 안)을 기다리는 사이 상자가 바뀌면 handleDialog 0회·거절', async () => {
  const { run, st } = dlgFake({ holdMs: 400 })
  const holder = run(['snapshot']) // 상자 없을 때 시작, 독점을 400ms 쥠
  await sleep(50)
  st.dialog = P1
  const acc = run(['dialog', 'accept', TEXT])
  await sleep(150)
  st.dialog = P2
  const r = await acc
  say('가-2 독점 대기', r, st)
  assert.equal(withText(st).length, 0, '확인하지 않은 둘째 상자에 글이 넘어감')
  assert.equal(r.ok, false)
  await holder.catch(() => {})
})
test('must2 대조(나): 800ms 예외 길에서도 상자가 안 바뀌면 글 1회', async () => {
  const { run, st } = dlgFake({ holdMs: 1800, opens: true })
  const opener = run(['click', '@e1'])
  await sleep(150)
  assert.equal(st.dialog, P1, '시험 쪽 문제: click 이 prompt 를 띄워야 함')
  const r = await run(['dialog', 'accept', TEXT])
  say('나-대조', r, st)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(withText(st).length, 1)
  await opener.catch(() => {})
})
test('must2 (나) 800ms 예외 길: prompt 를 연 명령이 쥔 사이 상자가 둘째 prompt 로 바뀌면 handleDialog 0회·거절', async () => {
  const { run, st } = dlgFake({ holdMs: 1800, opens: true })
  const opener = run(['click', '@e1'])
  await sleep(150)
  const acc = run(['dialog', 'accept', TEXT])
  await sleep(300)
  st.dialog = P2
  const r = await acc
  say('나 예외 길', r, st)
  assert.equal(withText(st).length, 0, '확인하지 않은 둘째 상자에 글이 넘어감')
  assert.equal(r.ok, false)
  await opener.catch(() => {})
})

// ───── must 3
function scrollFake() {
  const st = { on: false, calls: [] }
  const f = makeFake({
    chooserBegin: async () => { st.on = true; return { mark: 0 } },
    chooserEnd: async () => { st.on = false; return [] },
  }, async (args) => {
    st.calls.push([args[0], st.on])
    if (args[0] === 'click' && st.calls.filter((c) => c[0] === 'click').length === 1) return { success: false, data: null, error: 'Element is outside the viewport' }
    return { success: true, data: { ok: 1 } }
  })
  return { ...f, st }
}
test('must3 대조: 첫 click 시점은 파일 고르기 가로채기가 켜져 있다', async () => {
  const { run, st } = scrollFake()
  const r = await run(['click', '#b'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(st.calls[0], ['click', true])
})
test('must3 화면 밖 재시도의 scrollintoview·다시 click 시점에도 가로채기가 켜져 있어야 한다', async () => {
  const { run, st } = scrollFake()
  await run(['click', '#b'])
  console.log(`  [사실:must3] 엔진 호출(명령, 가로채기) ${JSON.stringify(st.calls)}`)
  const scroll = st.calls.find((c) => c[0] === 'scrollintoview')
  assert.ok(scroll, '시험 쪽 문제: 재시도 scrollintoview 가 불려야 함')
  assert.equal(scroll[1], true, 'scrollintoview 시점 가로채기 꺼짐')
  const again = st.calls.filter((c) => c[0] === 'click')[1]
  assert.ok(again, '시험 쪽 문제: 다시 click 이 불려야 함')
  assert.equal(again[1], true, '다시 click 시점 가로채기 꺼짐')
})
