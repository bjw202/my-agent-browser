// M10-3 (D-16 A, G11·G13): 스냅숏은 지금 화면 안만, 잘렸으면 끝 안내 한 줄, --full 은 쪽 전체, 첫 줄 머리말, 모두 출력 관문을 지남.
// 가짜 탭·가짜 엔진. 정답은 코드에서 베끼지 않고 손으로 적었다: 행 i 는 위 (i-1)*100, 높이 100 이라 화면 높이 300 이면 1~3행만 화면 안이다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { viewKeep, parseSnapshot, moreHint } from '../src/main/frames.mjs'

const EP = `ws://127.0.0.1:49230/${'d'.repeat(64)}`
const row = (i) => `- cell "항목 ${i}" [ref=e${i}]`
const rowsText = (n) => ['- heading "목록" [ref=e100]', ...Array.from({ length: n }, (_, k) => row(k + 1))].join('\n')
// 보기 정보: 머리 줄 하나(0~50) + 행들
const viewOf = (n, { vh = 300, scrollY = 0, pageH } = {}) => ({
  scrollY,
  vh,
  pageH: pageH ?? 50 + n * 100,
  nodes: [{ role: 'heading', name: '목록', top: 0, bottom: 50 }, ...Array.from({ length: n }, (_, k) => ({ role: 'cell', name: `항목 ${k + 1}`, top: 50 + k * 100, bottom: 150 + k * 100 }))],
  kids: [],
})

function setup({ n = 20, view, strict = false, secrets = [], owner = '일', text, extraTabs = {} } = {}) {
  const sent = []
  const engine = {
    run: async (_id, _ep, args) => {
      sent.push(args)
      if (args[0] === 'snapshot') return { success: true, data: { origin: 'http://x/', refs: Object.fromEntries(Array.from({ length: n }, (_, k) => ['e' + (k + 1), { role: 'cell' }])), snapshot: text ?? rowsText(n) } }
      return { success: true, data: {} }
    },
  }
  const tabs = {
    get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://x/', docGenOf: () => 1, frameHeadsOf: () => [],
    list: () => [{ id: 't1', space: 's1', owner }, { id: 't2', space: 's1', owner }, { id: 't3', space: 's2', owner: '다른' }],
    viewInfoOf: async () => view ?? viewOf(n),
    strictOf: () => strict,
    lastSecretsOf: () => secrets,
    ...extraTabs,
  }
  const h = createHandler({ tabs, engine, settleMs: 0 })
  return { sent, run: (args) => h({ op: 'run', tab: 't1', args }) }
}
const linesOf = (r) => r.data.snapshot.split('\n')

test('화면보다 긴 쪽: 화면 안 행만 남고 끝에 안내 줄(지금 위치·화면 높이·쪽 높이·--full)이 반드시 있다', async () => {
  const { run } = setup({ n: 20 })
  const r = await run(['snapshot'])
  assert.equal(r.ok, true, JSON.stringify(r))
  const L = linesOf(r)
  assert.match(L[0], /^\[탭 t1 · 작업 공간 s1 "일" · 탭 2개\]$/)
  const rows = L.filter((l) => l.includes('cell "항목 '))
  assert.deepEqual(rows.map((l) => /항목 (\d+)/.exec(l)[1]), ['1', '2', '3']) // 행 3 은 위 250~350 이라 화면(0~300)에 걸린다, 행 4 는 350 부터라 밖
  assert.match(L.at(-1), /아래에 더 있음/)
  assert.match(L.at(-1), /scrollY=0px/)
  assert.match(L.at(-1), /화면 높이 300px/)
  assert.match(L.at(-1), /쪽 높이 2050px/)
  assert.match(L.at(-1), /--full/)
  // 쪽 밖 ref 는 refs 표에서도 빠진다
  assert.deepEqual(Object.keys(r.data.refs).sort(), ['e1', 'e2', 'e3'])
})

test('화면 안에 다 들어가는 쪽: 안내 줄이 없고 줄은 하나도 잘리지 않는다', async () => {
  const { run } = setup({ n: 2, view: viewOf(2, { vh: 800 }) })
  const r = await run(['snapshot'])
  const L = linesOf(r)
  assert.equal(L.length, 1 + 3) // 머리말 + 머리 줄 + 행 둘
  assert.ok(!L.some((l) => l.includes('더 있음')))
})

test('스크롤한 위치: 그 화면 안 행만, 위쪽은 빠지고 안내 줄에 지금 위치가 적힌다', async () => {
  const { run } = setup({ n: 20, view: viewOf(20, { scrollY: 1000 }) })
  const r = await run(['snapshot', '-i'])
  const rows = linesOf(r).filter((l) => l.includes('cell "항목 ')).map((l) => /항목 (\d+)/.exec(l)[1])
  assert.deepEqual(rows, ['10', '11', '12', '13']) // 위 1000~1300 에 걸리는 행: 행 10(950~1050)~행 13(1250~1350)
  assert.match(linesOf(r).at(-1), /아래에 더 있음.*scrollY=1000px/)
})

test('snapshot --full 은 쪽 전체이고 안내 줄이 없고, 엔진에는 --full 이 가지 않는다', async () => {
  const { run, sent } = setup({ n: 20 })
  const r = await run(['snapshot', '--full'])
  const L = linesOf(r)
  assert.ok(L.some((l) => l.includes('항목 20')), '화면 밖 마지막 행이 있어야 한다')
  assert.ok(!L.some((l) => l.includes('더 있음')))
  assert.match(L[0], /^\[탭 t1 /)
  assert.deepEqual(sent.at(-1), ['snapshot'])
})

test('-s 와 --delta 는 자르지 않는다(엔진 뜻 그대로, --delta 와 함께인 --full 도 그대로 넘김), 머리말은 붙는다', async () => {
  for (const args of [['snapshot', '-s', 'table'], ['snapshot', '--delta'], ['snapshot', '--delta', '--full']]) {
    const { run, sent } = setup({ n: 20 })
    const r = await run(args)
    const L = linesOf(r)
    assert.ok(L.some((l) => l.includes('항목 20')), `${args.join(' ')}: 화면 밖 행이 그대로 있어야 한다`)
    assert.ok(!L.some((l) => l.includes('더 있음')))
    assert.match(L[0], /^\[탭 t1 /)
    assert.deepEqual(sent.at(-1), args)
  }
})

test('머리말·안내 줄·잘리지 않은 -s 출력이 모두 출력 관문을 지난다(일반 탭과 로그인한 탭 모두)', async () => {
  const secret = '987654'
  for (const strict of [false, true]) {
    // 안내 줄의 숫자(쪽 높이)와 머리말의 작업 공간 이름이 비밀 값과 같아도 나가지 않는다
    const { run } = setup({ n: 20, strict, secrets: [secret, 'HEADERSECRET77'], owner: 'HEADERSECRET77', view: viewOf(20, { pageH: 987654 }) })
    const r = await run(['snapshot'])
    const all = JSON.stringify(r)
    assert.ok(!all.includes(secret), `strict=${strict}: 안내 줄에 비밀 값이 남음`)
    assert.ok(!all.includes('HEADERSECRET77'), `strict=${strict}: 머리말에 비밀 값이 남음`)
    assert.match(linesOf(r)[0], /^\[탭 t1 · 작업 공간 s1 ".*" · 탭 2개\]$/)
    assert.match(linesOf(r).at(-1), /아래에 더 있음/)
    // 자르지 않는 -s 출력도 같은 관문
    const { run: run2 } = setup({ n: 3, strict, secrets: [secret], text: `- heading "값 ${secret} 끝" [ref=e1]` })
    const r2 = await run2(['snapshot', '-s', 'main'])
    assert.ok(!JSON.stringify(r2).includes(secret), `strict=${strict}: -s 출력에 비밀 값이 남음`)
  }
})

test('화면 안 정보를 못 읽으면 자르지 않고 엔진 답 그대로(머리말만 붙음)', async () => {
  const { run } = setup({ n: 5, extraTabs: { viewInfoOf: async () => null } })
  const r = await run(['snapshot'])
  const L = linesOf(r)
  assert.equal(L.length, 1 + 6)
  assert.ok(!L.some((l) => l.includes('더 있음')))
})

test('viewKeep: 같은 이름 줄이 여럿이어도 차례로 맞추고, 보이는 줄의 조상은 남고, 밖 줄은 빠진다', () => {
  const text = ['- navigation', '  - link "더보기" [ref=e1]', '  - link "더보기" [ref=e2]', '  - link "더보기" [ref=e3]'].join('\n')
  const v = {
    scrollY: 0, vh: 100, pageH: 900,
    nodes: [
      { role: 'navigation', name: '', top: 0, bottom: 900 },
      { role: 'link', name: '더보기', top: 10, bottom: 30 },
      { role: 'link', name: '더보기', top: 400, bottom: 420 },
      { role: 'link', name: '더보기', top: 800, bottom: 820 },
    ],
  }
  const lines = parseSnapshot(text)
  const k = viewKeep(lines, v)
  assert.deepEqual(k.keep, [true, true, false, false])
  assert.equal(moreHint(v).includes('아래에 더 있음'), true)
  assert.equal(moreHint({ scrollY: 0, vh: 100, pageH: 100 }), null)
})

// ── 칸: 칸마다 자기 화면 안만 ──
// 바깥 쪽(화면 500, 쪽 500): 머리 줄, 칸 0(위 50~250, 칸 화면 200·칸 쪽 600), 칸 1(위 900 — 바깥 화면 밖)
function setupFrames() {
  const log = []
  let ctx = null
  let valid = new Map()
  const frameRows = (k) => Array.from({ length: 6 }, (_, i) => `- cell "칸${k} 행${i + 1}" [ref=e${40 + k * 10 + i}]`)
  const engine = {
    run: async (_id, _ep, args) => {
      log.push({ args, ctx })
      if (args[0] === 'frame') {
        if (args[1] === 'main') return (ctx = null), { success: true, data: { frame: 'main' } }
        const ref = String(args[1]).replace(/^@/, '')
        if (!valid.has(ref)) return { success: false, error: `Unknown ref: ${args[1]}` }
        ctx = valid.get(ref)
        return { success: true, data: { frame: 'x' } }
      }
      if (args[0] === 'snapshot') {
        valid = new Map()
        if (ctx === null) {
          valid.set('e2', 0)
          valid.set('e3', 1)
          return { success: true, data: { refs: {}, removedRefs: [], snapshot: ['- heading "바깥" [ref=e1]', '- Iframe [ref=e2]', '- Iframe [ref=e3]'].join('\n') } }
        }
        return { success: true, data: { refs: {}, removedRefs: [], snapshot: frameRows(ctx).join('\n') } }
      }
      if (args[0] === 'get' && args[1] === 'attr') return { success: true, data: { value: args[3] === 'name' ? `f${valid.size ? '' : ''}${args[2] === '@e2' ? '0' : '1'}` : '' } }
      return { success: true, data: {} }
    },
  }
  const inner = (k) => ({
    scrollY: 0, vh: 200, pageH: 600,
    nodes: Array.from({ length: 6 }, (_, i) => ({ role: 'cell', name: `칸${k} 행${i + 1}`, top: i * 100, bottom: i * 100 + 100 })),
    kids: [],
  })
  const view = {
    scrollY: 0, vh: 500, pageH: 500,
    nodes: [
      { role: 'heading', name: '바깥', top: 0, bottom: 50 },
      { role: 'iframe', name: '', top: 50, bottom: 250 },
      { role: 'iframe', name: '', top: 900, bottom: 1100 },
    ],
    kids: [inner(0), inner(1)],
  }
  const tabs = {
    get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://x/', docGenOf: () => 1, list: () => [{ id: 't1' }],
    frameHeadsOf: () => [{ name: 'f0', origin: 'http://a.test', kids: [] }, { name: 'f1', origin: 'http://a.test', kids: [] }],
    viewInfoOf: async () => view,
  }
  const h = createHandler({ tabs, engine, settleMs: 0 })
  return { log, run: (args) => h({ op: 'run', tab: 't1', args }) }
}

test('칸이 있는 쪽: 칸마다 자기 화면 안 행만(칸 머리 줄은 남음), 바깥 화면 밖 칸은 들어가 읽지도 않고, 칸 안 안내 줄이 붙는다', async () => {
  const { run, log } = setupFrames()
  const r = await run(['snapshot'])
  assert.equal(r.ok, true, JSON.stringify(r))
  const L = linesOf(r)
  const head = L.findIndex((l) => l.startsWith('- frame "f0"'))
  assert.ok(head > 0, L.join('\n'))
  const inFrame = L.slice(head + 1).filter((l) => l.startsWith('  '))
  assert.deepEqual(inFrame.filter((l) => l.includes('cell')).map((l) => /행(\d+)/.exec(l)[1]), ['1', '2']) // 칸 화면 200 → 행 1(0~100)·행 2(100~200)
  assert.ok(inFrame.some((l) => /칸 안 아래에 더 있음.*칸 화면 높이 200px.*칸 쪽 높이 600px/.test(l)), inFrame.join('\n'))
  assert.ok(!L.some((l) => l.startsWith('- frame "f1"')), '바깥 화면 밖 칸의 머리 줄은 없어야 한다')
  assert.ok(!log.some((x) => x.args[0] === 'frame' && x.args[1] === '@e3'), '화면 밖 칸에는 들어가지 않는다')
  assert.equal(log.at(-1).ctx, null) // 끝에 주 칸으로 돌아와 있다
  // 바깥 쪽은 다 화면 안이라 바깥 안내 줄은 없다(맨 끝 줄이 칸 안 안내가 아님)
  assert.ok(!/^- \(아래에 더 있음/.test(L.at(-1)))
})
