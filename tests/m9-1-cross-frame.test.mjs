// M9-1 (나)(라)(마): 시험 모드 앱 + 흉내 사이트(127.0.0.1 frameset 안 localhost 다른 출처 칸).
//  (나) 다른 출처 칸 단추를 Iframe ref(frame @eN → snapshot → click @eM)로 눌러 칸 안 글이 바뀜 3/3 (새 snapshot 으로 칸 안 글을 읽어 확인)
//  (라) 다른 출처 칸 글의 합성 쿠키·표 꼴 글이 mab snapshot 답에서 가려짐(앱 응답 관문이 칸 글을 실제로 지남)
//  (마) 다른 출처 칸 쪽 탭의 엄격 표시와 까닭이 고치기 전과 같음(지금은 strict, 까닭 probe)
import assert from 'node:assert/strict'
import test from 'node:test'
import { M9_COOKIE, M9_TICKET } from '../scripts/intranet-sim/server.mjs'
import { frontApp, refsOf, sleep, snapText, startEnv } from './m9-1-env.mjs'

const WS = /wss?:\/\/[^\s"'\\]+/g
let env
const front0 = frontApp()
test.before(async () => { env = await startEnv('a') })
test.after(async () => {
  const r = await env.stop()
  assert.equal(r.daemonPidFiles, 0, '남은 엔진 데몬 없음')
  assert.equal(frontApp(), front0, '앞 앱 이름이 앞뒤로 같음')
})

const iframeRefs = (r) => Object.entries(refsOf(r)).filter(([, v]) => v?.role === 'Iframe').map(([k]) => k)
const buttonRef = (r, name) => Object.entries(refsOf(r)).find(([, v]) => v?.role === 'button' && v?.name === name)?.[0]

test('(나) 다른 출처 칸 단추를 Iframe ref 로 눌러 칸 안 글이 바뀐다 3/3', async () => {
  let ok = 0
  const times = []
  for (let i = 0; i < 3; i++) {
    const tab = await env.open(`${env.sim.app}/m9/xo`)
    const t0 = Date.now()
    const why = []
    try {
      const s0 = await env.run(tab, ['snapshot'])
      const frames = iframeRefs(s0)
      assert.equal(frames.length, 2, `칸이 둘이어야 함: ${JSON.stringify(refsOf(s0)).slice(0, 200)}`)
      let btn = null
      let cur = s0
      for (let k = 0; k < frames.length; k++) {
        if (k > 0) { await env.run(tab, ['frame', 'main']); cur = await env.run(tab, ['snapshot']) } // ref 는 snapshot 마다 새로 매겨지므로 메인에서 다시 뜬다
        const f = iframeRefs(cur)[k]
        const fr = await env.run(tab, ['frame', '@' + f])
        if (!fr.ok) { why.push(`frame @${f} 실패 ${String(fr.error).replace(WS, 'ws://…').slice(0, 80)}`); continue }
        const s = await env.run(tab, ['snapshot'])
        if (snapText(s).includes('CELL CROSS')) { btn = buttonRef(s, '누르기 CROSS'); break }
      }
      if (!btn) why.push('다른 출처 칸 안 단추 ref 를 못 찾음')
      else {
        const c = await env.run(tab, ['click', '@' + btn])
        if (!c.ok) why.push(`click 실패 ${String(c.error).replace(WS, 'ws://…').slice(0, 100)}`)
        const after = snapText(await env.run(tab, ['snapshot'])) // 새 snapshot 으로 칸 안 글을 읽는다(ref 만 보지 않음)
        if (!after.includes('CLICKED CROSS')) why.push('누른 뒤 칸 안 글이 CLICKED CROSS 로 안 바뀜')
        if (after.includes('CELL CROSS')) why.push('누른 뒤에도 옛 글 CELL CROSS 가 남음')
      }
    } catch (e) { why.push(String(e.message).slice(0, 200)) }
    times.push(Date.now() - t0)
    if (why.length === 0) ok++
    else console.log(`  실패 ${i + 1}: ${why.join(' / ')}`)
    await env.send({ op: 'tab-close', tab })
  }
  console.log(`  (나) 다른 출처 칸 ref 누르기 ${ok}/3, 한 회 ms: ${times.join(', ')}`)
  assert.equal(ok, 3)
})

test('(라) 다른 출처 칸 글의 합성 쿠키·표 꼴 글이 mab snapshot 답에서 가려진다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xc`)
  await sleep(300)
  const s0 = await env.run(tab, ['snapshot'])
  let inFrame = null
  let cur = s0
  for (let k = 0; k < iframeRefs(s0).length; k++) {
    if (k > 0) { await env.run(tab, ['frame', 'main']); cur = await env.run(tab, ['snapshot']) }
    await env.run(tab, ['frame', '@' + iframeRefs(cur)[k]])
    const s = await env.run(tab, ['snapshot'])
    if (snapText(s).includes('CELL COOKIE')) { inFrame = s; break }
  }
  assert.ok(inFrame, '다른 출처 칸 안 글(CELL COOKIE)이 snapshot 에 나와야 관문이 칸 글을 지난 것이다')
  const text = JSON.stringify(inFrame)
  assert.ok(!text.includes(M9_COOKIE), '합성 쿠키 값이 답에 없어야 함')
  assert.ok(!text.includes(M9_TICKET), '합성 표 값이 답에 없어야 함')
  assert.ok(text.includes('쿠키 값 가림'), '쿠키 자리에 가림 표시가 있어야 함(관문이 칸 글을 지났다는 증거)')
  assert.ok(text.includes('표 가림'), '표 자리에 가림 표시가 있어야 함')
  // 칸 밖(메인) snapshot 에 이어 붙는 칸 글이 있다면 거기도 같다
  await env.run(tab, ['frame', 'main'])
  const sm = JSON.stringify(await env.run(tab, ['snapshot']))
  assert.ok(!sm.includes(M9_COOKIE) && !sm.includes(M9_TICKET))
  await env.send({ op: 'tab-close', tab })
})

test('(마) 다른 출처 칸 쪽 탭의 엄격 표시와 까닭은 고치기 전과 같다(strict, 까닭 probe)', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xo`)
  await env.run(tab, ['snapshot'])
  await sleep(300)
  const info = (await env.send({ op: 'tab-list' })).data.tabs.find((t) => t.id === tab)
  assert.equal(info.strict, true, JSON.stringify(info).replace(WS, 'ws://…'))
  const reasons = env.log().split('\n').filter((l) => l.includes('로그인한 탭') && l.includes(tab))
  assert.ok(reasons.length >= 1 && reasons.every((l) => /까닭 probe/.test(l)), `까닭이 probe 하나여야 함: ${reasons.join(' | ').replace(WS, 'ws://…').replace(/https?:\/\/\S+/g, '주소')}`)
  // 칸이 없는 쪽(기존 쪽)은 엄격이 아니다 — 대조
  const plain = await env.open(`${env.sim.app}/m9/cell?name=PLAIN`)
  await env.run(plain, ['snapshot'])
  const info2 = (await env.send({ op: 'tab-list' })).data.tabs.find((t) => t.id === plain)
  assert.ok(!info2.strict)
  await env.send({ op: 'tab-close', tab })
  await env.send({ op: 'tab-close', tab: plain })
})
