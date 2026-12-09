// M9-3 가짜 탭·가짜 엔진: 칸만 보기(snapshot --frame @칸머리ref)와 엄격 탭의 frame @eN → snapshot 길. 정답 글은 손으로 적었다.
// 가짜 엔진의 알려진 사실은 tests/m9-2-frame-link.test.mjs 와 같다(새 snapshot 은 앞 ref 를 지우고, frame @ref 는 지금 칸 안 칸 줄 ref 로만 들어간다). 엔진 snapshot 에는 --frame 옵션이 없다.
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


const HEAD = /^\[탭 t1 · 작업 공간 없음 · 전체 탭 \d+개\]$/
const shapeOf = (t) => t.split('\n').map((l) => l.replace(/ref=e\d+/g, 'ref=eN'))
const refOfHead = (snap, name) => new RegExp(`- frame "${name}"[^\\n]*ref=(e\\d+)`).exec(snap)?.[1]

const PAGE = () =>
  frame('main', 'http://a.test', [item('heading', 'MAIN'), item('button', 'Main Btn')], [
    frame('fa', 'http://a.test', [item('heading', 'CELL A'), item('button', 'Btn A')]),
    frame('fb', 'http://b.test:81', [item('heading', 'CELL B'), item('button', 'Btn B')], [
      frame('fc', 'http://b.test:81', [item('heading', 'CELL C'), item('button', 'Btn C')]),
      frame('fd', 'http://c.test', [item('heading', 'CELL D'), item('button', 'Btn D')]),
    ]),
  ])

test('snapshot --frame @칸머리ref: 그 칸 글만(칸 안 칸은 들여 이어 붙임), 다른 칸·바깥 글은 없다', async () => {
  const { run, eng } = setup(PAGE())
  const full = (await run(['snapshot'])).data.snapshot
  const fb = refOfHead(full, 'fb')
  const r = await run(['snapshot', '--frame', '@' + fb])
  assert.equal(r.ok, true, JSON.stringify(r))
  // 손으로 쓴 정답
  assert.match(r.data.snapshot.split('\n')[0], HEAD, '첫 줄은 머리말(G11)')
  assert.deepEqual(shapeOf(r.data.snapshot).slice(1), [
    '- frame "fb" (http://b.test:81) [ref=eN]:',
    '  - heading "CELL B" [ref=eN]',
    '  - button "Btn B" [ref=eN]',
    '  - frame "fc" (http://b.test:81) [ref=eN]:',
    '    - heading "CELL C" [ref=eN]',
    '    - button "Btn C" [ref=eN]',
    '  - frame "fd" (http://c.test) [ref=eN]:',
    '    - heading "CELL D" [ref=eN]',
    '    - button "Btn D" [ref=eN]',
  ])
  assert.ok(!r.data.snapshot.includes('MAIN') && !r.data.snapshot.includes('CELL A'))
  assert.equal(eng.ctxNow(), '', '앱이 들어갔다 나와 주 칸으로 돌아옴')
  // --frame=@eN 꼴도 같다
  const r2 = await run(['snapshot', `--frame=@${fb}`])
  assert.deepEqual(shapeOf(r2.data.snapshot), shapeOf(r.data.snapshot))
})

test('칸만 보기 답의 칸 안 칸 머리 ref 로 더 좁혀 보고, 그 답의 단추 ref 를 바로 누른다', async () => {
  const { run, eng } = setup(PAGE())
  const full = (await run(['snapshot'])).data.snapshot
  const view = (await run(['snapshot', '--frame', '@' + refOfHead(full, 'fb')])).data.snapshot
  const fd = refOfHead(view, 'fd')
  const r = await run(['snapshot', '--frame', '@' + fd])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.match(r.data.snapshot.split('\n')[0], HEAD, '첫 줄은 머리말(G11)')
  assert.deepEqual(shapeOf(r.data.snapshot).slice(1), ['- frame "fd" (http://c.test) [ref=eN]:', '  - heading "CELL D" [ref=eN]', '  - button "Btn D" [ref=eN]'])
  const btn = /button "Btn D" \[ref=(e\d+)\]/.exec(r.data.snapshot)[1]
  eng.clicks.length = 0
  const c = await run(['click', '@' + btn])
  assert.equal(c.ok, true, JSON.stringify(c))
  assert.deepEqual(eng.clicks, ['Btn D'])
  assert.equal(eng.ctxNow(), '')
})

test('에이전트가 골라 둔 칸 맥락(frame 선택자)은 칸만 보기 뒤에도 그대로다', async () => {
  const { run, eng } = setup(PAGE())
  const full = (await run(['snapshot'])).data.snapshot
  const fb = refOfHead(full, 'fb')
  assert.equal((await run(['frame', '@' + refOfHead(full, 'fa')])).ok, true)
  assert.equal(eng.ctxNow(), '0')
  const r = await run(['snapshot', '--frame', '@' + fb])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.ok(r.data.snapshot.includes('CELL B') && !r.data.snapshot.includes('CELL A'))
  assert.equal(eng.ctxNow(), '0', '골라 둔 칸 fa 로 되돌림')
})

test('모르는 ref·칸이 아닌 ref·칸 구성이 바뀐 ref·이동 뒤 ref 는 엉뚱한 칸을 보이지 않고 한 줄 실패', async () => {
  const page = PAGE()
  const { run } = setup(page)
  const full = (await run(['snapshot'])).data.snapshot
  const fb = refOfHead(full, 'fb')
  const btn = /button "Btn A" \[ref=(e\d+)\]/.exec(full)[1]
  for (const bad of ['@e999', '@' + btn, 'main', '#x']) {
    const r = await run(['snapshot', '--frame', bad])
    assert.equal(r.ok, false, bad)
    assert.ok(!JSON.stringify(r).includes('CELL'), bad)
    assert.ok(/snapshot/.test(r.error) && !r.error.includes('\n'), `${bad}: ${r.error}`)
  }
  // 이름이 같은 칸이 하나 더 생김 → 어느 칸인지 확인하지 못함
  page.kids.push(frame('fb', 'http://b.test:81', [item('heading', 'CELL B2')]))
  const r = await run(['snapshot', '--frame', '@' + fb])
  assert.equal(r.ok, false)
  assert.ok(!JSON.stringify(r).includes('CELL B'), JSON.stringify(r))
  assert.match(r.error, /칸 구성이 바뀌어/)
  // 이동 뒤에는 앞 칸 머리 ref 를 쓰지 않는다
  const { run: run2 } = setup(PAGE())
  const f2 = (await run2(['snapshot'])).data.snapshot
  await run2(['open', 'http://x/'])
  const r3 = await run2(['snapshot', '--frame', '@' + refOfHead(f2, 'fa')])
  assert.equal(r3.ok, false)
  assert.ok(!r3.data && !JSON.stringify(r3).includes('CELL A'))
})

test('칸만 보기 답도 응답 관문을 지난다: 칸 안 비밀번호 값·머리 줄 주소의 토큰 꼴이 가려진다', async () => {
  const PW = 'SYNTHPW-frameview-5521'
  const TOKEN = 'f'.repeat(64)
  const page = frame('main', 'http://a.test', [item('heading', 'MAIN')], [
    frame('f1', `ws://127.0.0.1:55555/${TOKEN}`, [item('heading', `값 ${PW} 끝`)], [frame('f2', 'http://z.test', [item('heading', `안 ${PW}`)])]),
  ])
  const { run } = setup(page, { passwordInfo: async () => ({ count: 0, values: [PW], frames: [] }) })
  const full = (await run(['snapshot'])).data.snapshot
  const r = await run(['snapshot', '--frame', '@' + refOfHead(full, 'f1')])
  assert.equal(r.ok, true, JSON.stringify(r))
  const all = JSON.stringify(r)
  assert.ok(all.includes('f1') && all.includes('f2'))
  assert.ok(!all.includes(PW) && !all.includes(TOKEN))
})

test('엄격 탭: snapshot --frame 은 엔진 전 strict_tab 이고 거절 글에 frame @eN → snapshot 길이 있다', async () => {
  const { run, eng } = setup(PAGE(), { strictOf: () => true })
  const full = (await run(['snapshot'])).data.snapshot
  const n0 = eng.log.length
  const r = await run(['snapshot', '--frame', '@' + refOfHead(full, 'fa')])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'strict_tab')
  assert.match(r.error, /frame @eN/)
  assert.match(r.error, /snapshot/)
  assert.equal(eng.log.length, n0, '엔진을 부르지 않음')
})

test('엄격 탭: frame @eN 뒤 snapshot 은 그 칸 글만, 칸 안 칸 머리 ref 도 앱이 정체로 찾아 고른다, frame main 뒤는 모든 칸', async () => {
  const { run, eng } = setup(PAGE(), { strictOf: () => true })
  const full = (await run(['snapshot'])).data.snapshot
  assert.ok(full.includes('CELL A') && full.includes('CELL D'))
  assert.equal((await run(['frame', '@' + refOfHead(full, 'fa')])).ok, true)
  let r = await run(['snapshot'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.ok(r.data.snapshot.includes('CELL A') && !r.data.snapshot.includes('CELL B') && !r.data.snapshot.includes('MAIN'), r.data.snapshot)
  // 엔진의 ref 표가 칸 안 것으로 바뀐 뒤에도 앞 snapshot 의 칸 머리 ref(fb)는 엉뚱한 칸을 고르지 않는다
  assert.equal((await run(['frame', '@' + refOfHead(full, 'fb')])).ok, true)
  r = await run(['snapshot'])
  assert.ok(r.data.snapshot.includes('CELL B') && !r.data.snapshot.includes('CELL A'), r.data.snapshot)
  // 칸 안 칸(fd): 이은 snapshot 의 머리 ref 는 엔진 표에 없어도 앱이 사슬로 들어간다
  assert.equal((await run(['frame', 'main'])).ok, true)
  const again = (await run(['snapshot'])).data.snapshot
  assert.equal((await run(['frame', '@' + refOfHead(again, 'fd')])).ok, true)
  assert.equal(eng.ctxNow(), '1/1')
  r = await run(['snapshot'])
  assert.ok(r.data.snapshot.includes('CELL D') && !r.data.snapshot.includes('CELL C') && !r.data.snapshot.includes('CELL B'), r.data.snapshot)
  assert.equal((await run(['frame', 'main'])).ok, true)
  r = await run(['snapshot'])
  for (const w of ['MAIN', 'CELL A', 'CELL B', 'CELL C', 'CELL D']) assert.ok(r.data.snapshot.includes(w), w)
})

test('엄격 탭: 칸만 보기 답(frame @eN 뒤 snapshot)도 관문을 지난다', async () => {
  const PW = 'SYNTHPW-strictview-7733'
  const page = frame('main', 'http://a.test', [item('heading', 'MAIN')], [frame('f1', 'http://z.test', [item('heading', `값 ${PW} 끝`)])])
  const { run } = setup(page, { strictOf: () => true, passwordInfo: async () => ({ count: 0, values: [PW], frames: [] }) })
  const full = (await run(['snapshot'])).data.snapshot
  assert.equal((await run(['frame', '@' + refOfHead(full, 'f1')])).ok, true)
  const r = await run(['snapshot'])
  assert.ok(JSON.stringify(r).includes('값') && !JSON.stringify(r).includes(PW), JSON.stringify(r))
})
