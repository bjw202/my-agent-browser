// M9-2 가짜 탭·가짜 엔진: 칸 잇기(머리 줄·들여쓰기·칸 안 칸·ref 기억·관문 한 번·칸 없는 쪽 그대로·겹친 명령·넣는 순간 확인).
// 가짜 엔진은 진짜 엔진의 알려진 사실을 따른다: 새 snapshot 은 앞 ref 를 지우고(Unknown ref), `frame @ref` 는 지금 칸 안의 칸 줄 ref 로만 들어가고,
// 첫 snapshot 에서는 다른 출처 칸 안이 비어 나온다. 정답 글은 코드에서 베끼지 않고 손으로 적었다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49230/${'d'.repeat(64)}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 쪽 모양: 칸 트리. 각 칸 { name, origin, items: [{ role, name, type? }], kids: [칸] }
function makeEngine(page, { delay = 1 } = {}) {
  let ctx = [] // 지금 칸 사슬(칸 번호들)
  const refIds = new Map() // 요소(객체) → 안 바뀌는 ref 번호
  let next = 1
  const idOf = (o) => (refIds.has(o) ? refIds.get(o) : (refIds.set(o, 'e' + next++), refIds.get(o)))
  let valid = new Map() // 마지막 snapshot 이 준 ref → 요소
  const log = [] // { args, ctx }
  const clicks = []
  const fills = []
  const frameAt = (path) => path.reduce((f, k) => f.kids[k], page)
  const cur = () => frameAt(ctx)
  const run = async (_id, _ep, args) => {
    await sleep(delay)
    log.push({ args, ctx: ctx.join('/') })
    const cmd = args[0]
    if (cmd === 'frame') {
      if (args[1] === 'main') {
        ctx = []
        return { success: true, data: { frame: 'main' } }
      }
      const el = valid.get(String(args[1]).replace(/^@/, ''))
      if (!el || el.kind !== 'frame') return { success: false, error: `Unknown ref: ${args[1]}` }
      ctx = [...ctx, el.index]
      return { success: true, data: { frame: el.frame.name } }
    }
    if (cmd === 'snapshot') {
      valid = new Map()
      const lines = []
      const f = cur()
      for (const it of f.items) {
        const ref = idOf(it)
        valid.set(ref, { kind: 'item', it })
        lines.push(`- ${it.role} "${it.name}" [ref=${ref}]`)
      }
      f.kids.forEach((k, index) => {
        const ref = idOf(k)
        valid.set(ref, { kind: 'frame', frame: k, index })
        lines.push(`- Iframe [ref=${ref}]`)
        if (k.inline && !k.kids.length) for (const it of k.items) {
          const r = idOf(it)
          valid.set(r, { kind: 'item', it })
          lines.push(`  - ${it.role} "${it.name}" [ref=${r}]`)
        }
      })
      return { success: true, data: { origin: 'http://x/', refs: {}, removedRefs: [], snapshot: lines.join('\n') } }
    }
    const refArg = args.find((a, i) => i > 0 && /^@e\d+$/.test(a))
    if (refArg) {
      const e = valid.get(refArg.slice(1))
      // 진짜 엔진처럼 칸 요소의 name·src 속성도 읽힌다(칸 정체 확인용)
      if (e?.kind === 'frame' && cmd === 'get' && args[1] === 'attr') return { success: true, data: { value: args[3] === 'name' ? (e.frame.name ?? '') : (e.frame.src ?? '') } }
      if (!e || e.kind !== 'item') return { success: false, error: `Unknown ref: ${refArg}` }
      if (cmd === 'click') return clicks.push(e.it.uid ?? e.it.name), { success: true, data: { clicked: refArg } }
      if (cmd === 'fill') return fills.push([e.it.name, args[2]]), { success: true, data: { filled: refArg } }
      if (cmd === 'get' && args[1] === 'attr') return { success: true, data: { value: e.it.type ?? 'text' } }
    }
    if (cmd === 'get' && args[1] === 'text') return { success: true, data: { text: 'ok' } }
    return { success: true, data: {} }
  }
  return { run, log, clicks, fills, ctxNow: () => ctx.join('/') }
}

const item = (role, name, extra = {}) => ({ role, name, ...extra })
const frame = (name, origin, items, kids = [], extra = {}) => ({ name, origin, items, kids, ...extra })
const heads = (f) => f.kids.map((k) => ({ name: k.name, origin: k.origin, kids: heads(k) }))

function setup(page, extraTabs = {}, engOpts) {
  const eng = makeEngine(page, engOpts)
  const tabs = {
    get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', docGenOf: () => 1,
    frameHeadsOf: () => heads(page),
    ...extraTabs,
  }
  const h = createHandler({ tabs, engine: { run: eng.run }, settleMs: 0 })
  const run = (args, tab = 't1') => h({ op: 'run', tab, args })
  return { eng, h, run }
}

// 쪽: 바깥 글 + 단추, 칸 A(같은 출처), 칸 B(다른 출처, 그 안에 칸 C·D)
const PAGE = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN'), item('button', 'Main Btn')], [
    frame('fa', 'http://a.test', [item('heading', 'CELL A'), item('button', 'Btn A')]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B')], [
      frame('fc', 'http://b.test:81', [item('heading', 'CELL C'), item('button', 'Btn C')]),
      frame('fd', 'http://c.test', [item('heading', 'CELL D'), item('button', 'Btn D'), item('button', 'Same', { uid: 'S1' }), item('button', 'Same', { uid: 'S2' })]),
    ]),
  ])

test('칸마다 떠서 머리 줄 아래 들여 이어 붙인다(칸 안 칸까지, 머리 줄에 이름·출처·ref)', async () => {
  const { run } = setup(PAGE())
  const r = await run(['snapshot'])
  assert.equal(r.ok, true, JSON.stringify(r))
  const all = r.data.snapshot.split('\n')
  assert.match(all[0], /^\[탭 t1 · 작업 공간 없음 · 전체 탭 \d+개\]$/, '첫 줄은 머리말(G11)')
  const lines = all.slice(1)
  // 손으로 쓴 정답(들여쓰기 2칸씩). ref 번호는 엔진이 붙이므로 머리 줄의 [ref=eN] 은 모양만 본다.
  const shape = lines.map((l) => l.replace(/ref=e\d+/g, 'ref=eN'))
  assert.deepEqual(shape, [
    '- heading "MAIN" [ref=eN]',
    '- button "Main Btn" [ref=eN]',
    '- frame "fa" (http://a.test) [ref=eN]:',
    '  - heading "CELL A" [ref=eN]',
    '  - button "Btn A" [ref=eN]',
    '- frame "fb" (http://b.test:81) [ref=eN]:',
    '  - heading "CELL B" [ref=eN]',
    '  - button "Btn B" [ref=eN]',
    '  - frame "fc" (http://b.test:81) [ref=eN]:',
    '    - heading "CELL C" [ref=eN]',
    '    - button "Btn C" [ref=eN]',
    '  - frame "fd" (http://c.test) [ref=eN]:',
    '    - heading "CELL D" [ref=eN]',
    '    - button "Btn D" [ref=eN]',
    '    - button "Same" [ref=eN]',
    '    - button "Same" [ref=eN]',
  ])
})

test('칸 안 ref 가 새 snapshot 에 지워져도 칸 안 칸 단추까지 바로 눌린다(엉뚱한 요소를 누르지 않는다)', async () => {
  const { run, eng } = setup(PAGE())
  const snap = (await run(['snapshot'])).data.snapshot
  const refOf = (label) => new RegExp(`${label}" \\[ref=(e\\d+)\\]`).exec(snap)[1]
  for (const label of ['Btn C', 'Btn A', 'Btn B', 'Btn D', 'Main Btn']) {
    const r = await run(['click', '@' + refOf(label)])
    assert.equal(r.ok, true, `${label}: ${JSON.stringify(r)}`)
  }
  assert.deepEqual(eng.clicks, ['Btn C', 'Btn A', 'Btn B', 'Btn D', 'Main Btn'])
  assert.equal(eng.ctxNow(), '', '누른 뒤 주 칸으로 돌아와 있음')
})

test('같은 역할·이름이 여럿이면 몇째인지까지 기억해 맞는 것을 누르고, 앞 snapshot 뒤 개수가 달라졌으면 누르지 않고 다시 snapshot 하라는 한 줄 실패', async () => {
  const page = PAGE()
  const { run, eng } = setup(page)
  const snap = (await run(['snapshot'])).data.snapshot
  const same = [...snap.matchAll(/button "Same" \[ref=(e\d+)\]/g)].map((m) => m[1])
  assert.equal(same.length, 2)
  assert.equal((await run(['click', '@' + same[1]])).ok, true)
  assert.equal((await run(['click', '@' + same[0]])).ok, true)
  assert.deepEqual(eng.clicks, ['S2', 'S1'], '몇째인지까지 맞게 누름')
  eng.clicks.length = 0
  page.kids[1].kids[1].items.pop() // 앞 snapshot 뒤 같은 이름 단추 하나가 사라짐: 어느 것인지 모호
  const r = await run(['click', '@' + same[0]])
  assert.equal(r.ok, false)
  assert.match(r.error, /snapshot 으로 다시/)
  assert.ok(!r.error.includes('\n'))
  assert.deepEqual(eng.clicks, [], '엉뚱한 것을 누르지 않음')
})

test('쪽이 바뀌면(문서 세대) 앞 snapshot 의 칸 안 ref 는 누르지 않는다', async () => {
  let gen = 1
  const { run, eng } = setup(PAGE(), { docGenOf: () => gen })
  const snap = (await run(['snapshot'])).data.snapshot
  gen = 2
  const r = await run(['click', '@' + /Btn A" \[ref=(e\d+)\]/.exec(snap)[1]])
  assert.equal(r.ok, false)
  assert.match(r.error, /snapshot 으로 다시/)
  assert.deepEqual(eng.clicks, [])
})

test('칸이 없는 쪽은 엔진 답 그대로, 엔진 호출은 snapshot 한 번뿐', async () => {
  const { run, eng } = setup(frame('main', 'http://a.test', [item('heading', 'ONLY'), item('button', 'B')]))
  const r = await run(['snapshot'])
  const only = r.data.snapshot.split('\n')
  assert.match(only[0], /^\[탭 t1 · 작업 공간 없음 · 전체 탭 \d+개\]$/, '첫 줄은 머리말(G11)')
  assert.equal(only.slice(1).join('\n'), '- heading "ONLY" [ref=e1]\n- button "B" [ref=e2]')
  assert.deepEqual(eng.log.map((l) => l.args), [['snapshot']])
})

test('이은 글 전체가 응답 관문을 지난다: 칸 안 글의 비밀번호 값·머리 줄 주소의 토큰 꼴이 가려진다', async () => {
  const PW = 'SYNTHPW-frame-xyz-9981'
  const TOKEN = 'e'.repeat(64)
  const page = frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('f1', `ws://127.0.0.1:55555/${TOKEN}`, [item('heading', `값 ${PW} 끝`)]),
  ])
  const { run } = setup(page, { passwordInfo: async () => ({ count: 0, values: [PW], frames: [] }) })
  const r = await run(['snapshot'])
  assert.equal(r.ok, true, JSON.stringify(r))
  const all = JSON.stringify(r)
  assert.ok(!all.includes(PW), '칸 안 비밀번호 값이 답에 없음')
  assert.ok(!all.includes(TOKEN), '머리 줄 주소의 토큰이 답에 없음')
  assert.match(r.data.snapshot, /- frame "f1"/)
})

test('겹친 명령이 칸 옮기기와 섞이지 않는다: 칸을 도는 동안 다른 명령은 모두 주 칸에서 돈다', async () => {
  const { run, eng } = setup(PAGE(), {}, { delay: 3 })
  const first = await run(['snapshot'])
  const snap = first.data.snapshot
  const ref = (label) => new RegExp(`${label}" \\[ref=(e\\d+)\\]`).exec(snap)[1]
  eng.log.length = 0
  eng.clicks.length = 0
  // 칸 도는 일을 먼저 걸고, 그 도는 중간중간(2ms 마다) get text 를 끼워 넣는다
  const jobs = [run(['snapshot']), run(['click', '@' + ref('Btn C')]), run(['click', '@' + ref('Btn A')]), run(['click', '@' + ref('Btn D')]), run(['snapshot'])]
  for (let i = 0; i < 40; i++) {
    await sleep(2)
    jobs.push(run(['get', 'text', '#x' + i]))
  }
  const res = await Promise.all(jobs)
  assert.ok(res.every((x) => x.ok), JSON.stringify(res.filter((x) => !x.ok)))
  assert.deepEqual([...eng.clicks].sort(), ['Btn A', 'Btn C', 'Btn D'])
  // 칸 옮기기 일(frame·snapshot·lazy click)이 도는 동안 끼어든 get text 가 없어야 한다: get text 는 늘 주 칸에서, 그 앞뒤로 칸 안에 있지 않다
  for (const l of eng.log.filter((x) => x.args[0] === 'get' && x.args[1] === 'text')) assert.equal(l.ctx, '', `get text 가 칸 ${l.ctx} 안에서 돌았음`) // 앱이 칸 안에서 하는 get attr(칸 정체 읽기)는 끼어든 명령이 아니다
})

test('칸 안 칸 입력: 일반 칸은 채워지고 비밀번호 칸이거나 확인 못 하면 보내지 않는다', async () => {
  const page = frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('f1', 'http://b.test', [item('textbox', '아이디', { type: 'text' }), item('textbox', '비밀번호', { type: 'password' })]),
  ])
  const { run, eng } = setup(page)
  const snap = (await run(['snapshot'])).data.snapshot
  const ref = (label) => new RegExp(`${label}" \\[ref=(e\\d+)\\]`).exec(snap)[1]
  const ok = await run(['fill', '@' + ref('아이디'), 'hello'])
  assert.equal(ok.ok, true, JSON.stringify(ok))
  const no = await run(['fill', '@' + ref('비밀번호'), 'SECRETX'])
  assert.equal(no.ok, false)
  assert.equal(no.code, 'secret_input')
  assert.deepEqual(eng.fills, [['아이디', 'hello']], '비밀번호 칸에는 보내지 않음')
})

test('비밀번호 칸이 있었던 탭(M9-5)에서도 칸 안 일반 칸 입력은 칸 안 ref 로 확인한 뒤 되고, 비밀번호 칸은 거절된다', async () => {
  const page = frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('f1', 'http://b.test', [item('textbox', '아이디', { type: 'text' }), item('textbox', '비밀번호', { type: 'password' })]),
  ])
  const { run, eng } = setup(page, { sawPasswordOf: () => true })
  const snap = (await run(['snapshot'])).data.snapshot
  const ref = (label) => new RegExp(`${label}" \\[ref=(e\\d+)\\]`).exec(snap)[1]
  const ok = await run(['fill', '@' + ref('아이디'), 'hello'])
  assert.equal(ok.ok, true, JSON.stringify(ok))
  const no = await run(['fill', '@' + ref('비밀번호'), 'SECRETX'])
  assert.equal(no.ok, false)
  assert.equal(no.code, 'secret_input')
  assert.deepEqual(eng.fills, [['아이디', 'hello']])
})

test('칸을 도는 사이 사람 차례가 되면 엔진에 누름을 보내지 않는다', async () => {
  let turn = null
  const page = PAGE()
  const { run, eng } = setup(page, { humanTurnOf: () => turn })
  const snap = (await run(['snapshot'])).data.snapshot
  const ref = /Btn D" \[ref=(e\d+)\]/.exec(snap)[1]
  eng.log.length = 0
  const job = run(['click', '@' + ref])
  await sleep(6) // 칸을 도는 중간
  turn = { reason: 'handoff' }
  const r = await job
  assert.equal(r.ok, false)
  assert.equal(r.code, 'human_turn')
  assert.deepEqual(eng.clicks, [])
})

test('같은 ref 가 두 칸에 보이면(엔진이 번호를 겹쳐 줌) 어느 쪽인지 몰라 누르지 않는다', async () => {
  const a = item('button', 'Same Name')
  const b = item('button', 'Same Name')
  const page = frame('main', 'http://a.test', [item('heading', 'MAIN')], [frame('f1', 'http://a.test', [a]), frame('f2', 'http://b.test', [b])])
  const eng = makeEngine(page)
  // 두 칸 스냅숏이 같은 번호(e99)를 쓰는 엔진
  const dup = { ...eng, run: async (id, ep, args) => {
    const r = await eng.run(id, ep, args)
    if (args[0] === 'snapshot' && typeof r.data?.snapshot === 'string') r.data.snapshot = r.data.snapshot.replace(/\[ref=e\d+\]/g, (m, off, str) => (str.slice(Math.max(0, off - 20), off).includes('Same Name') ? '[ref=e99]' : m))
    return r
  } }
  const tabs = { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', docGenOf: () => 1, frameHeadsOf: () => heads(page) }
  const h = createHandler({ tabs, engine: { run: dup.run }, settleMs: 0 })
  const snap = (await h({ op: 'run', tab: 't1', args: ['snapshot'] })).data.snapshot
  assert.equal([...snap.matchAll(/button "Same Name" \[ref=e99\]/g)].length, 2, snap)
  const r = await h({ op: 'run', tab: 't1', args: ['click', '@e99'] })
  assert.equal(r.ok, false)
  assert.match(r.error, /snapshot 으로 다시/)
  assert.deepEqual(eng.clicks, [])
})
