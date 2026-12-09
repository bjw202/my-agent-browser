// M9-3 시험 모드 앱 + 흉내 사이트(진짜 엔진): 엄격이 아닌 탭 snapshot --frame @칸머리ref 가 그 칸 글만,
// 엄격 탭(다른 출처 칸 쪽)은 snapshot --frame 거절 글에 frame @eN 길이 있고 frame @eN → snapshot 이 그 칸 글만, frame main 뒤 snapshot 은 모든 칸,
// 칸 안 합성 쿠키·표·비밀번호 값은 칸만 보기 답에 없고, 모르는 ref 는 한 줄 실패.
import assert from 'node:assert/strict'
import test from 'node:test'
import { M9_COOKIE, M9_TICKET } from '../scripts/intranet-sim/server.mjs'
import { frontApp, sleep, snapText, startEnv } from './m9-1-env.mjs'

let env
const front0 = frontApp()
test.before(async () => { env = await startEnv('c') })
test.after(async () => {
  const r = await env.stop()
  assert.equal(r.daemonPidFiles, 0, '남은 엔진 데몬 없음')
  assert.equal(frontApp(), front0, '앞 앱 이름이 앞뒤로 같음')
})
const headRef = (snap, name) => new RegExp(`- frame "${name}"[^\\n]*ref=(e\\d+)`).exec(snap)?.[1]
const strictOf = async (tab) => (await env.send({ op: 'tab-list' })).data.tabs.find((t) => t.id === tab)?.strict
const close = (tab) => env.send({ op: 'tab-close', tab })

test('엄격이 아닌 탭: snapshot --frame @eN 은 그 칸 글만(다른 칸·바깥 글 없음), 그 답의 ref 를 바로 누른다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xf?same=1`)
  await sleep(300)
  const full = snapText(await env.run(tab, ['snapshot']))
  assert.ok(!(await strictOf(tab)), '같은 출처 칸만 있는 쪽은 엄격이 아님')
  assert.ok(full.includes('FORM SAME') && full.includes('FORM CROSS') && full.includes('XF'), full)
  const cross = headRef(full, 'cross')
  assert.ok(cross, full)
  const r = await env.run(tab, ['snapshot', '--frame', '@' + cross])
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300))
  const view = snapText(r)
  assert.match(view.split('\n')[0], new RegExp(`^\\[탭 ${tab} · 작업 공간 (없음|\\S+( ".*")?) · (전체 )?탭 \\d+개\\]$`), '첫 줄은 머리말(G11)')
  assert.match(view.split('\n').slice(1).join('\n'), /^- frame "cross" \(http:\/\/[^)]+\) \[ref=e\d+\]:\n  - /)
  assert.ok(view.includes('FORM CROSS') && !view.includes('FORM SAME') && !view.includes('XF'), view)
  const hov = /button "올리기 CROSS"[^\n]*ref=(e\d+)/.exec(view)?.[1]
  assert.ok(hov, view)
  assert.equal((await env.run(tab, ['hover', '@' + hov])).ok, true)
  const after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(after.includes('HOVERED CROSS') && after.includes('FORM SAME'), after)
  await close(tab)
})

test('모르는 ref·칸이 아닌 ref 는 칸 글 없이 한 줄 실패', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xf?same=1`)
  await sleep(300)
  const full = snapText(await env.run(tab, ['snapshot']))
  const btn = /button "올리기 SAME"[^\n]*ref=(e\d+)/.exec(full)[1]
  for (const bad of ['@e999', '@' + btn]) {
    const r = await env.run(tab, ['snapshot', '--frame', bad])
    assert.equal(r.ok, false, bad)
    assert.ok(!JSON.stringify(r).includes('FORM '), JSON.stringify(r))
    assert.ok(!String(r.error).includes('\n') && /snapshot/.test(r.error), r.error)
  }
  await close(tab)
})

test('엄격 탭(다른 출처 칸): snapshot --frame 은 거절되고 글에 frame @eN 길이 있다, frame @eN → snapshot 이 그 칸 글만, frame main 뒤는 모든 칸', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xf`)
  await sleep(300)
  const full = snapText(await env.run(tab, ['snapshot']))
  assert.equal(await strictOf(tab), true)
  const cross = headRef(full, 'cross')
  const same = headRef(full, 'same')
  const rej = await env.run(tab, ['snapshot', '--frame', '@' + cross])
  assert.equal(rej.ok, false)
  assert.equal(rej.code, 'strict_tab')
  assert.match(rej.error, /frame @eN/)
  assert.ok(!JSON.stringify(rej).includes('FORM CROSS'))
  const fr = await env.run(tab, ['frame', '@' + cross])
  assert.equal(fr.ok, true, JSON.stringify(fr).slice(0, 300))
  let view = snapText(await env.run(tab, ['snapshot']))
  assert.ok(view.includes('FORM CROSS') && !view.includes('FORM SAME') && !view.includes('XF'), view)
  // 칸 안에서 보인 snapshot 으로 엔진의 ref 표가 바뀐 뒤에도 앞 머리 ref(same)는 엉뚱한 칸을 고르지 않는다
  assert.equal((await env.run(tab, ['frame', '@' + same])).ok, true)
  view = snapText(await env.run(tab, ['snapshot']))
  assert.ok(view.includes('FORM SAME') && !view.includes('FORM CROSS'), view)
  assert.equal((await env.run(tab, ['frame', 'main'])).ok, true)
  const all = snapText(await env.run(tab, ['snapshot']))
  assert.ok(all.includes('FORM SAME') && all.includes('FORM CROSS') && all.includes('XF'), all)
  await close(tab)
})

test('칸 안 합성 쿠키·표 값은 칸만 보기 답에 없다(엄격 탭의 frame @eN → snapshot). 비밀번호 값은 가짜 엔진 시험(m9-3-frame-view)이 본다', async () => {
  const tc = await env.open(`${env.sim.app}/m9/xc`)
  await sleep(300)
  const fc = snapText(await env.run(tc, ['snapshot']))
  const rc = headRef(fc, 'cross') ?? /- frame [^\n]*\(http:\/\/localhost[^\n]*ref=(e\d+)/.exec(fc)?.[1]
  assert.ok(rc, fc)
  assert.equal((await env.run(tc, ['frame', '@' + rc])).ok, true)
  const cv = JSON.stringify(await env.run(tc, ['snapshot']))
  assert.ok(cv.includes('CELL COOKIE') && !cv.includes('CELL SAME'), cv)
  assert.ok(!cv.includes(M9_COOKIE) && !cv.includes(M9_TICKET))
  await close(tc)
})
