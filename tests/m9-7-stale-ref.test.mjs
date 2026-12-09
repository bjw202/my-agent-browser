// M9-7: 쪽을 다시 불러온 뒤 앞 snapshot 의 옛 ref 로 누르면 엔진 영문 글이 아니라 "snapshot 을 다시 뜨라"는 한국어 한 줄이어야 한다. 엉뚱한 곳은 안 눌린다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sleep, snapText, startEnv } from './m9-1-env.mjs'

let env
test.before(async () => { env = await startEnv('7') })
test.after(async () => { const r = await env.stop(); console.log('데몬 pid 파일', r.daemonPidFiles); assert.equal(r.daemonPidFiles, 0) })
const ref = (t, role, name, nth = 0) => [...t.matchAll(new RegExp(`- ${role} "${name}"[^\\n]*ref=(e\\d+)`, 'g'))][nth]?.[1]
const base = () => env.sim.app

async function staleCase(path, btnName, nth) {
  const tab = await env.open(base() + path)
  await sleep(400)
  const t = snapText(await env.run(tab, ['snapshot']))
  const old = ref(t, 'button', btnName, nth)
  assert.ok(old, t)
  assert.equal((await env.run(tab, ['reload'])).ok, true)
  await sleep(500)
  const c = await env.run(tab, ['click', '@' + old])
  const msg = JSON.stringify(c)
  assert.notEqual(c.ok, true, msg)
  assert.ok(!/Unknown ref/.test(msg), msg)
  const text = String(c.error ?? c.data?.error ?? '')
  assert.ok(/[가-힣]/.test(text) && text.includes('snapshot') && !text.includes('\n'), msg)
  const after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(!/CLICKED/.test(after), after)
  // 새 snapshot 의 ref 는 그대로 눌린다
  const fresh = ref(after, 'button', btnName, nth)
  assert.ok(fresh, after)
  assert.equal((await env.run(tab, ['click', '@' + fresh])).ok, true)
  await sleep(300)
  assert.match(snapText(await env.run(tab, ['snapshot'])), /CLICKED/)
  await env.send({ op: 'tab-close', tab })
}

test('(가) 칸 있는 쪽: reload 뒤 옛 칸 ref click → 한국어 안내, 안 눌림, 새 ref 는 눌림', () => staleCase('/m9/many?n=3&x=1', '누르기 F1', 0))
test('(나) 칸 없는 쪽: reload 뒤 옛 ref click 도 같은 결', async () => {
  const tab = await env.open(base() + '/m9/form?name=Z')
  await sleep(400)
  const t = snapText(await env.run(tab, ['snapshot']))
  const old = ref(t, 'button', '올리기 Z')
  assert.ok(old, t)
  await env.run(tab, ['reload'])
  await sleep(500)
  const c = await env.run(tab, ['click', '@' + old])
  const msg = JSON.stringify(c)
  assert.notEqual(c.ok, true, msg)
  assert.ok(!/Unknown ref/.test(msg) && /snapshot/.test(msg) && /[가-힣]/.test(msg), msg)
  const fresh = ref(snapText(await env.run(tab, ['snapshot'])), 'button', '올리기 Z')
  assert.equal((await env.run(tab, ['hover', '@' + fresh])).ok, true)
  await env.send({ op: 'tab-close', tab })
})
