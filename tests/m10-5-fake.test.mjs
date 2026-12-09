// M10-5 (G15·G17 + 엉뚱한 칸 채우기): 가짜 탭·가짜 엔진. 정답 글은 손으로 적었다(코드에서 베끼지 않음).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler, nthSelector } from '../src/main/commands.mjs'
import { locFor } from '../src/main/frames.mjs'

const EP = `ws://127.0.0.1:49231/${'f'.repeat(64)}`
function setup({ cands = null, fill = null, engineRun = null } = {}) {
  const sent = []
  const engine = {
    run: async (_id, _ep, args) => {
      sent.push(args)
      if (engineRun) return engineRun(args)
      if (args[0] === 'snapshot') return { success: true, data: { origin: 'http://x/', refs: { e1: { role: 'button', name: 'Go' } }, snapshot: '- button "Go" [ref=e1]' } }
      return { success: true, data: {} }
    },
  }
  const tabs = {
    get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://x/', docGenOf: () => 1, frameHeadsOf: () => [], list: () => [{ id: 't1' }],
    strictOf: () => false, humanTurnOf: () => null,
    ...(cands ? { candidatesOf: async () => cands } : {}),
    ...(fill ? { fillCheckOf: async () => fill } : {}),
  }
  const h = createHandler({ tabs, engine, settleMs: 0 })
  return { sent, acts: () => sent.filter((a) => a[0] !== 'snapshot'), run: (args) => h({ op: 'run', tab: 't1', args }) }
}

test('여러 개 걸린 click: 엔진에 안 보내고 1초 안 거절, 개수·후보·고치는 법', async () => {
  const s = setup({ cands: { total: 3, vis: 2, items: [{ n: 0, tag: 'button', vis: true, text: 'Alpha' }, { n: 1, tag: 'button', vis: true, text: 'Beta' }, { n: 2, tag: 'button', vis: false, text: '' }] } })
  const t0 = Date.now()
  const r = await s.run(['click', 'button.b'])
  assert.ok(Date.now() - t0 < 1000)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'ambiguous')
  assert.deepEqual(s.acts(), [])
  assert.match(r.error, /3개/)
  assert.match(r.error, /보이는 것 2개/)
  assert.match(r.error, /숨은 것 1개/)
  assert.match(r.error, /"Alpha"/)
  assert.match(r.error, /"Beta"/)
  assert.match(r.error, /@ref/)
  assert.match(r.error, />> nth=N/)
  assert.ok(!r.error.includes('\n'))
})
test('--timeout 을 줘도, loc=href 로 바뀐 선택자도 같은 거절(M10-4 확인 nice ①)', async () => {
  const c = { total: 2, vis: 2, items: [{ n: 0, tag: 'a', vis: true, text: 'Late' }, { n: 1, tag: 'a', vis: true, text: 'Late' }] }
  const s = setup({ cands: c })
  const r = await s.run(['click', 'loc=href:/late', '--timeout', '1500'])
  assert.equal(r.code, 'ambiguous')
  assert.deepEqual(s.acts(), [])
  assert.match(r.error, /a\[href="\/late"\]/)
})
test('하나뿐이면 그대로 엔진으로, @ref·find·>> nth 는 건드리지 않음', async () => {
  const s = setup({ cands: { total: 1, vis: 1, items: [] } })
  assert.equal((await s.run(['click', '#only'])).ok, true)
  const m = setup({ cands: { total: 5, vis: 5, items: [] } })
  assert.equal((await m.run(['click', '@e1'])).ok, true)
  assert.equal((await m.run(['click', 'li.item >> nth=2'])).ok, true)
  assert.deepEqual(m.acts()[1], ['find', 'nth', '2', 'li.item', 'click'])
  assert.deepEqual(nthSelector(['dblclick', 'li >> nth=1']).error?.length > 0, true)
  assert.equal(nthSelector(['click', 'li']), null)
})
test('읽기(get count)는 여러 개여도 거절하지 않는다', async () => {
  const s = setup({ cands: { total: 4, vis: 4, items: [] } })
  assert.equal((await s.run(['get', 'count', 'li'])).ok, true)
})
test('낡은 ref 와 모르는 ref: 글이 서로 다르고 둘 다 한국어, 영문 엔진 글 없음', async () => {
  const s = setup({
    engineRun: (a) => (a[0] === 'snapshot' ? { success: true, data: { origin: 'x', refs: { e1: {} }, snapshot: '- button "Go" [ref=e1]' } } : { success: false, error: `Unknown ref: ${a[1]}` }),
  })
  await s.run(['snapshot'])
  const stale = await s.run(['click', '@e1'])
  const unknown = await s.run(['click', '@e9'])
  assert.equal(stale.ok, false)
  assert.equal(unknown.ok, false)
  assert.notEqual(stale.error, unknown.error)
  for (const x of [stale, unknown]) assert.ok(/[가-힣]/.test(x.error) && !/Unknown ref/.test(x.error) && x.error.includes('snapshot') && !x.error.includes('\n'), x.error)
  assert.match(unknown.error, /나온 적 없는/)
  assert.match(stale.error, /쪽이 바뀌어/)
})
test('엉뚱한 칸 채우기: 찾은 칸이 못 채우면 ok 가 아니고 엉뚱한 칸에 들어갔다는 사실, 값은 없음', async () => {
  const s = setup({ fill: { known: true, ok: false, kind: 'wrong', target: '<div>', field: '<input>#other' } })
  const r = await s.run(['find', 'text', 'Hello', 'fill', 'SECRETTYPED-42'])
  assert.equal(r.ok, false)
  assert.match(r.error, /엉뚱한 칸/)
  assert.ok(!r.error.includes('SECRETTYPED-42'))
  const h = setup({ fill: { known: true, ok: false, kind: 'hidden', target: '<input>#h' } })
  const r2 = await h.run(['find', 'label', 'Hid', 'fill', 'abc'])
  assert.equal(r2.ok, false)
  assert.match(r2.error, /숨은 칸/)
  const good = setup({ fill: { known: true, ok: true } })
  assert.equal((await good.run(['find', 'label', 'Name', 'fill', 'abc'])).ok, true)
  const unk = setup({ fill: { known: false } })
  assert.equal((await unk.run(['find', 'label', 'Name', 'fill', 'abc'])).ok, true)
  const click = setup({ fill: { known: true, ok: false, kind: 'wrong', target: 'x', field: 'y' } })
  assert.equal((await click.run(['find', 'text', 'Go', 'click'])).ok, true) // fill·type 이 아니면 보지 않는다
})
test('loc=href: 비밀 질의가 든 링크에는 붙이지 않는다(M10-4 확인 nice ②)', () => {
  const rows = [
    ['/ok?page=2', true],
    ['/tok?token=SECRETTOK123&x=1', false],
    ['/a?x=1&api_key=ZZZ', false],
    ['/b?next=%3Fticket%3DABC', false],
    ['http://user:pw@host/p', false],
    ['/plain', true],
  ]
  const lines = rows.map((_, i) => ({ raw: `- link "L${i}" [ref=e${i + 1}]`, indent: 0, role: 'link', name: `L${i}`, ref: `e${i + 1}`, isIframe: false }))
  const v = {
    scrollY: 0, vh: 100, pageH: 100, kids: [],
    count: { hrefs: new Map(rows.map(([h]) => [h, 1])), ids: new Map(), names: new Map() },
    nodes: rows.map(([h], i) => ({ role: 'link', name: `L${i}`, top: 0, bottom: 10, dom: { tag: 'a', href: h } })),
  }
  const out = locFor(lines, v, { strict: false })
  rows.forEach(([h, want], i) => assert.equal(String(out.get(i) ?? '').startsWith('href:'), want, h)) // 비밀 꼴 링크는 href: 만 빠지고 이름 꼴 loc 로 대신 붙을 수 있다
})
