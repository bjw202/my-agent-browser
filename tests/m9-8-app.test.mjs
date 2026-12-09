// M9-8 시험 모드 앱 + 흉내 사이트: 자물쇠를 쥔 snapshot 들 뒤에 줄 선 click 이 사람 차례(handoff)로 거절되고 쪽이 안 바뀜, 사람 차례 탭의 snapshot·get title 은 그대로 됨.
import assert from 'node:assert/strict'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from './m9-1-env.mjs'

let env
const front0 = frontApp()
test.before(async () => { env = await startEnv('g') })
test.after(async () => {
  const r = await env.stop()
  assert.equal(r.daemonPidFiles, 0, '남은 엔진 데몬 없음')
  assert.equal(frontApp(), front0, '앞 앱 이름이 앞뒤로 같음')
})

test('칸 일이 자물쇠를 쥔 사이 사람에게 넘기면 줄 선 click 은 human_turn 이고 쪽이 안 바뀐다; 읽기는 된다', async () => {
  let rejected = 0
  for (let i = 0; i < 6 && rejected < 2; i++) {
    const tab = await env.open(`${env.sim.app}/m9/dup`)
    const snap = snapText(await env.run(tab, ['snapshot']))
    const ref = /- button "누르기 DUP"[^\n]*ref=(e\d+)/.exec(snap)?.[1]
    assert.ok(ref, snap)
    const holders = Array.from({ length: 4 }, () => env.run(tab, ['snapshot']))
    const click = env.run(tab, ['click', '@' + ref])
    const h = await env.send({ op: 'handoff', tab, note: 'm9-8' })
    assert.equal(h.ok, true, JSON.stringify(h))
    const [r] = await Promise.all([click, ...holders])
    const text = snapText(await env.run(tab, ['snapshot'])) // 사람 차례 탭의 읽기
    assert.equal((await env.run(tab, ['get', 'title'])).ok, true)
    if (r.ok === false) {
      assert.equal(r.code, 'human_turn', JSON.stringify(r).slice(0, 200))
      assert.ok(!text.includes('OUTER CLICKED'), '거절된 click 인데 쪽이 바뀜: ' + text)
      rejected++
    }
    await env.send({ op: 'tab-close', tab })
  }
  assert.ok(rejected >= 1, '자물쇠 기다림 사이 넘김이 한 번도 겹치지 않음')
})
