// M9-2 시험 모드 앱 + 흉내 사이트: 첫 snapshot 에 다른 출처 칸 안, 칸 안 칸, 이은 ref 로 click 뒤 칸 글 바뀜(새 snapshot 으로 읽어 확인),
// 엄격 탭에서도 됨, 칸 안 합성 비밀번호 값·쿠키·표가 이은 글에 없음, 칸 4·10·20 쪽 snapshot 시간(ms) 3회씩 기록.
import assert from 'node:assert/strict'
import test from 'node:test'
import { M9_COOKIE, M9_PASSWORD, M9_TICKET } from '../scripts/intranet-sim/server.mjs'
import { frontApp, sleep, snapText, startEnv } from './m9-1-env.mjs'

let env
const front0 = frontApp()
test.before(async () => { env = await startEnv('b') })
test.after(async () => {
  const r = await env.stop()
  assert.equal(r.daemonPidFiles, 0, '남은 엔진 데몬 없음')
  assert.equal(frontApp(), front0, '앞 앱 이름이 앞뒤로 같음')
})
const refOf = (snap, role, name) => new RegExp(`- ${role} "${name}"[^\\n]*ref=(e\\d+)`).exec(snap)?.[1]
const strictOf = async (tab) => (await env.send({ op: 'tab-list' })).data.tabs.find((t) => t.id === tab)?.strict

test('첫 snapshot 한 번에 다른 출처 칸 안이 나오고, 그 ref 로 바로 눌러 칸 글이 바뀐다(엄격 탭, 3/3)', async () => {
  let ok = 0
  for (let i = 0; i < 3; i++) {
    const tab = await env.open(`${env.sim.app}/m9/xo`)
    const first = await env.run(tab, ['snapshot']) // 엔진이 붙은 직후 첫 snapshot
    const snap = snapText(first)
    assert.ok(snap.includes('CELL SAME') && snap.includes('CELL CROSS'), `첫 snapshot 에 두 칸 글: ${snap}`)
    assert.match(snap, /- frame "cross" \(http:\/\/localhost:\d+\) \[ref=e\d+\]:/)
    assert.match(snap, /- frame "same" \(http:\/\/127\.0\.0\.1:\d+\) \[ref=e\d+\]:/)
    assert.equal(await strictOf(tab), true, '다른 출처 칸 쪽은 엄격 탭')
    const btn = refOf(snap, 'button', '누르기 CROSS')
    assert.ok(btn, snap)
    const c = await env.run(tab, ['click', '@' + btn])
    assert.equal(c.ok, true, JSON.stringify(c).slice(0, 200))
    const after = snapText(await env.run(tab, ['snapshot'])) // 새 snapshot 으로 칸 글을 읽는다
    if (after.includes('CLICKED CROSS') && !after.includes('CELL CROSS') && after.includes('CELL SAME')) ok++
    else console.log('  실패', after)
    // 앞 snapshot 의 ref 로 다른 칸 단추도 이어서 눌린다(같은 snapshot 에서 둘 다 고른 경우)
    await env.send({ op: 'tab-close', tab })
  }
  assert.equal(ok, 3)
})

test('한 snapshot 에서 고른 두 칸의 ref 를 이어서 눌러도 각자 맞는 칸이 바뀐다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xo`)
  const snap = snapText(await env.run(tab, ['snapshot']))
  const a = refOf(snap, 'button', '누르기 SAME')
  const b = refOf(snap, 'button', '누르기 CROSS')
  assert.equal((await env.run(tab, ['click', '@' + b])).ok, true)
  assert.equal((await env.run(tab, ['click', '@' + a])).ok, true)
  const after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(after.includes('CLICKED SAME') && after.includes('CLICKED CROSS'), after)
  await env.send({ op: 'tab-close', tab })
})

test('칸 안 칸(같은 출처 칸 안의 같은·다른 출처 칸)도 한 snapshot 에 나오고 눌린다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/nest`)
  await sleep(300)
  const snap = snapText(await env.run(tab, ['snapshot']))
  for (const w of ['NEST OUTER', 'MID', 'CELL INNER', 'CELL INNERX']) assert.ok(snap.includes(w), `${w} 없음: ${snap}`)
  assert.match(snap, /\n  - frame "inner"/) // 칸 안 칸은 한 단계 더 들여
  const x = refOf(snap, 'button', '누르기 INNERX')
  assert.equal((await env.run(tab, ['click', '@' + x])).ok, true)
  const after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(after.includes('CLICKED INNERX') && after.includes('CELL INNER') && !after.includes('CELL INNERX'), after)
  await env.send({ op: 'tab-close', tab })
})

test('칸이 없는 쪽(엄격 아님)은 칸 머리 줄이 없고 그대로 나온다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/cell?name=PLAIN`)
  const snap = snapText(await env.run(tab, ['snapshot']))
  assert.ok(snap.includes('CELL PLAIN') && !snap.includes('- frame'), snap)
  assert.ok(!(await strictOf(tab)))
  await env.send({ op: 'tab-close', tab })
})

test('칸 안 합성 쿠키·표·비밀번호 값은 이은 글에 없다(같은 snapshot 에서 칸 글은 나온다)', async () => {
  const tc = await env.open(`${env.sim.app}/m9/xc`)
  await sleep(300)
  const sc = await env.run(tc, ['snapshot'])
  const text = JSON.stringify(sc)
  assert.ok(text.includes('CELL COOKIE'), '칸 안 글은 나와야 함')
  assert.ok(!text.includes(M9_COOKIE) && !text.includes(M9_TICKET))
  assert.ok(text.includes('쿠키 값 가림') && text.includes('표 가림'))
  const tp = await env.open(`${env.sim.app}/m9/xpw`)
  await sleep(300)
  const sp = await env.run(tp, ['snapshot'])
  assert.ok(JSON.stringify(sp).includes('CELL PW'), '비밀번호 칸이 든 다른 출처 칸 글도 나옴')
  assert.ok(!JSON.stringify(sp).includes(M9_PASSWORD), '합성 비밀번호 값이 없음')
  // 그 칸의 비밀번호 칸에 AI 가 글자를 넣을 수 없다
  const snap = snapText(sp)
  const pw = /- textbox "비밀번호"[^\n]*ref=(e\d+)/.exec(snap)?.[1]
  assert.ok(pw, '비밀번호 칸 ref 가 snapshot 에 있음: ' + snap)
  const f = await env.run(tp, ['fill', '@' + pw, 'AI-TYPED-9'])
  assert.equal(f.ok, false)
  assert.ok(['secret_input', 'secret_unreadable'].includes(f.code), JSON.stringify(f).slice(0, 200))
  assert.ok(!JSON.stringify(snapText(await env.run(tp, ['snapshot']))).includes('AI-TYPED-9'))
  await env.send({ op: 'tab-close', tab: tc })
  await env.send({ op: 'tab-close', tab: tp })
})

test('바깥 단추와 칸 안 단추의 이름이 같아도 이은 ref 는 각자 맞는 쪽을 누른다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/dup`)
  await sleep(300)
  const snap = snapText(await env.run(tab, ['snapshot']))
  const refs = [...snap.matchAll(/button "누르기 DUP"[^\n]*ref=(e\d+)/g)].map((m) => m[1])
  assert.equal(refs.length, 2, snap)
  assert.notEqual(refs[0], refs[1], '이은 글에서 두 단추의 ref 가 달라야 함')
  assert.equal((await env.run(tab, ['click', '@' + refs[1]])).ok, true) // 칸 안
  let after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(after.includes('CLICKED DUP') && after.includes('OUTER DUP'), after)
  assert.equal((await env.run(tab, ['click', '@' + refs[0]])).ok, true) // 바깥
  after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(after.includes('OUTER CLICKED') && after.includes('CLICKED DUP'), after)
  await env.send({ op: 'tab-close', tab })
})

test('칸 안 ref 로 fill·hover 가 된다(같은 출처 칸 둘), 칸 글이 바뀐 것을 새 snapshot 으로 읽는다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xf?same=1`)
  await sleep(300)
  const snap = snapText(await env.run(tab, ['snapshot']))
  const box = (n) => new RegExp(`textbox "이름 ${n}"[^\\n]*ref=(e\\d+)`).exec(snap)?.[1]
  const hov = (n) => new RegExp(`button "올리기 ${n}"[^\\n]*ref=(e\\d+)`).exec(snap)?.[1]
  assert.ok(box('CROSS') && box('SAME') && hov('CROSS'), snap)
  assert.ok(!(await strictOf(tab)), '같은 출처 칸만 있는 쪽은 엄격이 아님')
  assert.equal((await env.run(tab, ['fill', '@' + box('CROSS'), 'hello-x'])).ok, true)
  assert.equal((await env.run(tab, ['fill', '@' + box('SAME'), 'hello-s'])).ok, true)
  let after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(after.includes('TYPED hello-x') && after.includes('TYPED hello-s'), after)
  assert.equal((await env.run(tab, ['hover', '@' + hov('CROSS')])).ok, true)
  after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(after.includes('HOVERED CROSS') && after.includes('TYPED hello-s'), after)
  await env.send({ op: 'tab-close', tab })
})

test('다른 출처 칸이 있는 엄격 탭: 칸 안 hover 는 되고, 글 넣기는 이미 있던 규칙(칸 정보를 못 읽으면 입력 거절)대로 앱이 엔진 전에 거절한다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xf`)
  await sleep(300)
  const snap = snapText(await env.run(tab, ['snapshot']))
  assert.equal(await strictOf(tab), true)
  const hov = /button "올리기 CROSS"[^\n]*ref=(e\d+)/.exec(snap)?.[1]
  const box = /textbox "이름 CROSS"[^\n]*ref=(e\d+)/.exec(snap)?.[1]
  assert.equal((await env.run(tab, ['hover', '@' + hov])).ok, true)
  const f = await env.run(tab, ['fill', '@' + box, 'nope-77'])
  assert.equal(f.ok, false)
  assert.equal(f.code, 'secret_unreadable')
  const after = snapText(await env.run(tab, ['snapshot']))
  assert.ok(after.includes('HOVERED CROSS') && !after.includes('nope-77'), after)
  await env.send({ op: 'tab-close', tab })
})

test('에이전트가 미리 frame 으로 칸을 골라 뒀으면 앱이 칸을 옮겨 누른 뒤 그 칸으로 되돌린다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xf`)
  await sleep(300)
  const snap = snapText(await env.run(tab, ['snapshot']))
  const hov = /button "올리기 CROSS"[^\n]*ref=(e\d+)/.exec(snap)?.[1]
  const fr = await env.run(tab, ['frame', 'iframe[name=same]'])
  assert.equal(fr.ok, true, JSON.stringify(fr).slice(0, 200))
  assert.equal((await env.run(tab, ['hover', '@' + hov])).ok, true) // 다른 출처 칸 안: 앱이 들어가 누르고 나온다
  const inSame = snapText(await env.run(tab, ['snapshot'])) // 골라 둔 칸(same) 맥락이 그대로면 그 칸 글만 나온다
  assert.ok(inSame.includes('FORM SAME') && !inSame.includes('XF') && !inSame.includes('CROSS'), inSame)
  await env.run(tab, ['frame', 'main'])
  const full = snapText(await env.run(tab, ['snapshot']))
  assert.ok(full.includes('HOVERED CROSS'), full)
  await env.send({ op: 'tab-close', tab })
})

test('칸 4·10·20 쪽 snapshot 시간(ms, 3회씩)을 적는다: 20칸이 3초를 넘지 않는다', async () => {
  const rows = []
  for (const [n, x, label] of [[4, 0, '같은 출처'], [4, 1, '섞음'], [10, 0, '같은 출처'], [10, 1, '섞음'], [20, 0, '같은 출처'], [20, 1, '섞음'], [20, 2, '모두 다른 출처']]) {
    const tab = await env.open(`${env.sim.app}/m9/many?n=${n}&x=${x}`)
    await sleep(400)
    const ms = []
    let last
    for (let i = 0; i < 3; i++) { const t0 = Date.now(); last = await env.run(tab, ['snapshot']); ms.push(Date.now() - t0) }
    const snap = snapText(last)
    for (let i = 0; i < n; i++) assert.ok(snap.includes(`CELL F${i}`), `칸 F${i} 없음 (n=${n},x=${x})`)
    rows.push(`칸 ${n} ${label}: ${ms.join(' / ')}ms`)
    if (n === 20) assert.ok(Math.max(...ms) < 3000, `20칸 ${label} ${ms}`)
    await env.send({ op: 'tab-close', tab })
  }
  // 앱이 칸마다 들어가야 하는 최악 꼴: 안이 빈 칸 20개(엔진이 안 내서 snapshot 마다 칸마다 들어감), 같은 출처·다른 출처
  for (const [x, label] of [[0, '같은 출처'], [2, '다른 출처']]) {
    const tab = await env.open(`${env.sim.app}/m9/many?n=20&x=${x}&empty=1`)
    await sleep(400)
    const ms = []
    let last
    for (let i = 0; i < 3; i++) { const t0 = Date.now(); last = await env.run(tab, ['snapshot']); ms.push(Date.now() - t0) }
    assert.equal(snapText(last).split('\n').filter((l) => l.includes('- frame')).length, 20, '칸 머리 줄 20개')
    rows.push(`칸 20 빈 칸(칸마다 들어감) ${label}: ${ms.join(' / ')}ms`)
    assert.ok(Math.max(...ms) < 3000, `빈 칸 20 ${label} ${ms}`)
    await env.send({ op: 'tab-close', tab })
  }
  console.log('  snapshot 시간(3회, 첫 회는 엔진 데몬 시작 포함)\n  ' + rows.join('\n  '))
})
