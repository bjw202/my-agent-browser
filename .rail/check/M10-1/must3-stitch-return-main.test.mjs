// M10-1-check must #3: 이은 snapshot 이 어떤 끝맺음(자식 칸 snapshot 직후 대화 상자 열림·사람 차례)으로 끝나도 엔진은 주 칸(frame main)으로 돌아와야 하고,
// 다음 일반 get 은 바깥 문서에서 돈다. 가짜 탭·엔진: 자식 칸 snapshot 응답 직후 상태를 세우고, 뒤에 도는 일이 끝난 다음(다음 요청 전에) 푼다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, item, setup, sleep } from '../../../tests/m9-6-fake.mjs'

const page = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], [frame('fa', 'http://b.test:81', [item('heading', 'CELL A'), item('button', 'Btn A')])])

async function scenario(ending) {
  let dialog = null
  let turn = null
  let eng
  const state = {
    delay: (args) => {
      // 자식 칸 안(ctx 가 비어 있지 않음)에서 snapshot 이 도는 순간: 응답이 나간 직후 상태가 선다
      if (ending !== 'normal' && args[0] === 'snapshot' && eng?.ctxNow() !== '') {
        if (ending === 'dialog') dialog = { type: 'alert', message: 'x' }
        if (ending === 'human') turn = { reason: 'handoff' }
      }
      return 1
    },
  }
  const made = setup(page(), { dialogOf: () => dialog, humanTurnOf: () => turn }, state)
  eng = made.eng
  const r = await made.run(['snapshot'])
  await sleep(400) // 앞 일이 뒤에서 마저 도는 시간을 준다(상태가 선 채로)
  dialog = null // 다음 요청 전에 푼다
  turn = null
  eng.log.length = 0
  const g = await made.run(['get', 'text', '#x'])
  const gl = eng.log.find((l) => l.args[0] === 'get')
  return { r, g, gl, ctxAfter: eng.ctxNow() }
}

for (const ending of ['dialog', 'human']) {
  test(`#3 자식 칸 snapshot 직후 ${ending === 'dialog' ? '대화 상자가 열려도' : '사람 차례가 열려도'} 엔진은 frame main 으로 돌아오고 다음 get 은 바깥 문서에서 돈다`, async () => {
    const { g, gl, ctxAfter } = await scenario(ending)
    assert.equal(g.ok, true, JSON.stringify(g))
    assert.ok(gl, 'get 이 엔진에 갔어야 한다')
    assert.equal(gl.ctx, '', `다음 get 이 자식 칸 안(ctx="${gl.ctx}")에서 돌았다`)
    assert.equal(ctxAfter, '')
  })
}

test('#3 대조: 끝맺음이 정상인 이은 snapshot 뒤 다음 get 은 바깥 문서', async () => {
  const { r, g, gl } = await scenario('normal')
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200))
  assert.match(r.data.snapshot, /CELL A/, '칸 글이 이어 붙었다')
  assert.equal(g.ok, true)
  assert.equal(gl.ctx, '')
})
