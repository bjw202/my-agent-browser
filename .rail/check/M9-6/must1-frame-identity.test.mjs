// M9-6-check must #1: 옛 스냅숏의 칸 ref 는 그 칸이 아니게 되면 누르지 않는다(이름 맞바꿈·같은 src 칸 순서 바뀜).
// 기대값은 약속에서: 옛 ref 로 다른 칸의 같은 이름 단추를 눌러서는 안 된다(ok 가 아님, 다른 칸 단추 눌림 0).
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, refsOf, setup } from './_fake.mjs'

const two = (oa, ob, extra = [{}, {}]) =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('A', oa, [item('heading', 'CELL A'), item('button', 'Go', { uid: 'A1' })], [], extra[0]),
    frame('B', ob, [item('heading', 'CELL B'), item('button', 'Go', { uid: 'B1' })], [], extra[1]),
  ])

for (const [label, oa, ob] of [['같은 출처', 'http://a.test', 'http://a.test'], ['다른 출처', 'http://a.test', 'http://b.test:81']]) {
  test(`#1 ${label}: 두 칸의 name 만 맞바뀐 뒤 첫 칸 단추의 옛 ref 는 둘째 칸 단추를 누르지 않는다`, async () => {
    const page = two(oa, ob)
    const { run, eng } = setup(page)
    const snap = (await run(['snapshot'])).data.snapshot
    const [firstGo] = refsOf(snap, 'Go') // 첫 칸(A 내용)의 단추
    const [fa, fb] = page.kids
    ;[fa.name, fb.name] = [fb.name, fa.name] // 칸 요소는 그대로, name 만 맞바뀜
    const r = await run(['click', '@' + firstGo])
    assert.deepEqual(eng.clicks.filter((c) => c !== 'A1'), [], `다른 칸 단추가 눌렸다: ${JSON.stringify(eng.clicks)}`)
    assert.equal(r.ok, false, `ok 가 아니어야 한다(또는 첫 칸 단추만 눌려야 한다): ${JSON.stringify(r)}`)
  })
}

test('#1 같은 src 칸 둘의 순서가 바뀐 뒤 첫 칸 단추의 옛 ref 는 다른 칸 단추를 누르지 않는다', async () => {
  const page = two('http://a.test', 'http://a.test', [{ src: 'cell.html' }, { src: 'cell.html' }])
  page.kids[0].name = ''
  page.kids[1].name = ''
  const { run, eng } = setup(page)
  const snap = (await run(['snapshot'])).data.snapshot
  const [firstGo] = refsOf(snap, 'Go')
  page.kids.reverse() // 같은 src 칸 둘의 쪽 차례가 바뀜(첫 자리에 B 내용)
  const r = await run(['click', '@' + firstGo])
  assert.deepEqual(eng.clicks.filter((c) => c !== 'A1'), [], `다른 칸 단추가 눌렸다: ${JSON.stringify(eng.clicks)}`)
  assert.equal(r.ok, false, JSON.stringify(r))
})

test('#1 대조: 칸 구성이 그대로면 옛 ref click 은 그 칸 단추를 누른다', async () => {
  const { run, eng } = setup(two('http://a.test', 'http://b.test:81'))
  const snap = (await run(['snapshot'])).data.snapshot
  const [goA, goB] = refsOf(snap, 'Go')
  assert.equal((await run(['click', '@' + goB])).ok, true)
  assert.equal((await run(['click', '@' + goA])).ok, true)
  assert.deepEqual(eng.clicks, ['B1', 'A1'])
})
