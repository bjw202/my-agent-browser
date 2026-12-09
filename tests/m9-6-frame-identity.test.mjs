// M9-6 must 1: 칸 ref 는 기억할 때의 칸 요소(엔진 ref 가 따라가는 수명 표지)와 지금 그 자리 칸이 같을 때만 누른다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, refsOf, setup } from './m9-6-fake.mjs'

const two = (oa, ob, extra = [{}, {}]) =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('A', oa, [item('heading', 'CELL A'), item('button', 'Go', { uid: 'A1' })], [], extra[0]),
    frame('B', ob, [item('heading', 'CELL B'), item('button', 'Go', { uid: 'B1' })], [], extra[1]),
  ])

for (const [label, oa, ob] of [['같은 출처', 'http://a.test', 'http://a.test'], ['다른 출처', 'http://a.test', 'http://b.test:81']]) {
  test(`name 맞바꿈(${label}) 뒤 옛 ref 는 아무것도 누르지 않고 다시 snapshot 한 줄 실패`, async () => {
    const page = two(oa, ob)
    const { run, eng } = setup(page)
    const [goA] = refsOf((await run(['snapshot'])).data.snapshot, 'Go')
    const [fa, fb] = page.kids
    ;[fa.name, fb.name] = [fb.name, fa.name]
    const r = await run(['click', '@' + goA])
    assert.deepEqual(eng.clicks, [])
    assert.equal(r.ok, false)
    assert.match(r.error, /snapshot/)
    assert.equal(eng.ctxNow(), '', '칸 안에 들어간 채 남지 않는다')
  })
}

test('같은 src 칸 둘의 순서가 바뀐 뒤 옛 ref 와 칸만 보기(frame @eN·snapshot --frame)는 거절', async () => {
  const page = two('http://a.test', 'http://a.test', [{ src: 'cell.html' }, { src: 'cell.html' }])
  page.kids[0].name = ''
  page.kids[1].name = ''
  const { run, eng } = setup(page)
  const snap = (await run(['snapshot'])).data.snapshot
  const [goA] = refsOf(snap, 'Go')
  const headRefs = [...snap.matchAll(/- frame[^\n]*\[ref=(e\d+)\]:/g)].map((m) => m[1])
  page.kids.reverse()
  assert.equal((await run(['click', '@' + goA])).ok, false)
  assert.equal((await run(['snapshot', '--frame', '@' + headRefs[0]])).ok, false)
  assert.equal((await run(['frame', '@' + headRefs[0]])).ok, false)
  assert.deepEqual(eng.clicks, [])
})

test('대조: 구성이 그대로면 옛 ref 로 칸 안 단추를 누르고 칸만 보기도 된다', async () => {
  const page = two('http://a.test', 'http://b.test:81')
  const { run, eng } = setup(page)
  const snap = (await run(['snapshot'])).data.snapshot
  const [goA, goB] = refsOf(snap, 'Go')
  assert.equal((await run(['click', '@' + goB])).ok, true)
  assert.equal((await run(['click', '@' + goA])).ok, true)
  assert.deepEqual(eng.clicks, ['B1', 'A1'])
  const head = /- frame "A"[^\n]*\[ref=(e\d+)\]/.exec(snap)[1]
  assert.equal((await run(['snapshot', '--frame', '@' + head])).ok, true)
})
