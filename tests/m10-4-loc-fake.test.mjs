// M10-4 (G12·G18): 스냅숏 줄의 `loc=`(쪽 전체에서 하나일 때만)와 `loc=` 선택자 받기. 가짜 탭·가짜 엔진.
// 정답은 코드에서 베끼지 않고 손으로 적었다(아래 표). 칸 값·비밀번호 칸 값은 loc 에 들어가지 않고, 받은 loc 는 바꾼 뒤 인자로 막기 검사를 받는다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49230/${'e'.repeat(64)}`
const FILLED = 'FILLEDVAL-4471' // 일반 칸에 채운 값
const PWVAL = 'PW-VALUE-9083' // 비밀번호 칸 값

// 줄 → 손으로 정한 기대(loc 뒤 글, 없으면 null)
const ROWS = [
  { line: '- link "Solo" [ref=e1]', want: 'href:/one', dom: { tag: 'a', href: '/one' } },
  { line: '- link "Twice" [ref=e2]', want: null, dom: { tag: 'a', href: '/dup' } }, // 같은 링크 셋: loc 없음
  { line: '- link "Twice" [ref=e3]', want: null, dom: { tag: 'a', href: '/dup' } },
  { line: '- link "Twice" [ref=e4]', want: null, dom: { tag: 'a', href: '/dup' } },
  { line: `- textbox "Search" [ref=e5]: ${FILLED}`, want: 'css:input[name="q"]', dom: { tag: 'input', name: 'q', type: 'text' } },
  { line: `- textbox "Pass" [ref=e6]: ${PWVAL}`, want: null, dom: { tag: 'input', name: 'pw', type: 'password' } }, // 비밀번호 칸: loc 없음
  { line: '- button "Go" [ref=e7]', want: 'css:#b1', dom: { tag: 'button', id: 'b1' } },
  { line: '- button "Go" [ref=e8]', want: null, dom: { tag: 'button' } }, // 이름이 같은 단추 둘, 속성도 없음
  { line: '- button "Save" [ref=e9]', want: 'role:button[name="Save"]', dom: { tag: 'button' } },
  { line: '- link "Edge" [ref=e10]', want: 'role:link[name="Edge"]', dom: { tag: 'a', href: '/edge' } }, // 같은 주소가 화면 밖에도 하나 더 있어 href 는 못 쓰고, 이름은 하나라 role 로
  { line: '- link "Edge again" [ref=e11]', want: null, dom: { tag: 'a', href: '/edge' }, top: 5000 },
]
const count = {
  hrefs: new Map([['/one', 1], ['/dup', 3], ['/edge', 2]]),
  ids: new Map([['b1', 1]]),
  names: new Map([['input\u0000q', 1], ['input\u0000pw', 1]]),
}
const roleOf = (line) => /^- (\w+) /.exec(line)[1]
const nameOf = (line) => /"([^"]*)"/.exec(line)[1]
const view = {
  scrollY: 0, vh: 1000, pageH: 5100, count, kids: [],
  nodes: ROWS.map((r, i) => ({ role: roleOf(r.line), name: nameOf(r.line), top: r.top ?? i * 30, bottom: (r.top ?? i * 30) + 20, dom: r.dom })),
}
const SNAP = ROWS.map((r) => r.line).join('\n')

function setup({ strict = false, humanTurn = null, dialog = null, passwordInfo = null, attrType = 'text', viewInfo = view } = {}) {
  const sent = []
  const engine = {
    run: async (_id, _ep, args) => {
      sent.push(args)
      if (args[0] === 'snapshot') return { success: true, data: { origin: 'http://x/', refs: {}, snapshot: SNAP } }
      if (args[0] === 'get' && args[1] === 'attr') return { success: true, data: { value: attrType } }
      return { success: true, data: {} }
    },
  }
  const tabs = {
    get: () => ({}), endpointOf: () => EP, dialogOf: () => dialog, urlOf: () => 'http://x/', docGenOf: () => 1, frameHeadsOf: () => [],
    list: () => [{ id: 't1' }], viewInfoOf: async () => viewInfo, strictOf: () => strict, humanTurnOf: () => humanTurn,
    ...(passwordInfo ? { passwordInfo: async () => passwordInfo } : {}),
  }
  const h = createHandler({ tabs, engine, settleMs: 0 })
  const acts = () => sent.filter((a) => a[0] !== 'snapshot' && !(a[0] === 'get' && a[1] === 'attr'))
  return { sent, acts, run: (args) => h({ op: 'run', tab: 't1', args }) }
}
const locOf = (snap, n) => {
  const l = snap.split('\n').find((x) => x.includes(`[ref=e${n}`))
  const m = /\[ref=e\d+, loc=(.+)\]/.exec(l ?? '')
  return m ? m[1] : null
}

test('스냅숏 줄에 loc: 한 번 나오는 링크·이름 있는 칸·id 단추·유일한 이름의 단추에만, 여럿이면 없음', async () => {
  const { run } = setup()
  const r = await run(['snapshot'])
  assert.equal(r.ok, true, JSON.stringify(r))
  ROWS.forEach((row, i) => assert.equal(locOf(r.data.snapshot, i + 1), row.want, `e${i + 1}: ${row.line}`))
})

test('같은 주소가 화면 밖에 하나 더 있으면 "여럿"이다(쪽 전체로 센다): 화면 안 Edge 에 loc=href 가 없다', async () => {
  const { run } = setup()
  const r = await run(['snapshot'])
  assert.ok(r.data.snapshot.includes('"Edge"'))
  assert.ok(!r.data.snapshot.includes('Edge again'), '화면 밖 줄은 잘려 있어야 이 시험이 뜻이 있다')
  assert.ok(!r.data.snapshot.includes('loc=href:/edge'))
})

test('loc 에는 채운 값이 없다: 일반 칸 값은 loc 글자 밖, 비밀번호 칸 값은 스냅숏 어디에도 0회(엄격 탭도)', async () => {
  for (const strict of [false, true]) {
    const { run } = setup({ strict, passwordInfo: { count: 1, focused: false, values: [PWVAL] } })
    const r = await run(['snapshot'])
    const snap = r.data.snapshot
    assert.ok(!snap.includes(PWVAL), `strict=${strict}: 비밀번호 칸 값이 나감`)
    for (const l of snap.split('\n')) {
      const m = /, loc=(.+)\]/.exec(l)
      if (m) assert.ok(!m[1].includes(FILLED) && !m[1].includes(PWVAL), `loc 에 값이: ${l}`)
    }
    assert.equal((snap.match(new RegExp(FILLED, 'g')) ?? []).length, 1, '일반 칸 값은 엔진이 원래 찍는 한 번뿐(loc 가 더하지 않음)')
    assert.equal(locOf(snap, 6), null)
  }
})

test('로그인한 탭에서는 href 를 싣지 않고, 나머지 loc 와 출력 관문은 그대로', async () => {
  const { run } = setup({ strict: true })
  const r = await run(['snapshot'])
  assert.equal(locOf(r.data.snapshot, 1), 'role:link[name="Solo"]') // href 대신 이름으로
  assert.equal(locOf(r.data.snapshot, 9), 'role:button[name="Save"]')
  assert.ok(!r.data.snapshot.includes('loc=href:'))
})

test('화면 안 판정 정보를 못 읽거나 모양이 다르면 줄은 한 글자도 바뀌지 않는다', async () => {
  for (const viewInfo of [null, { ...view, count: undefined }]) {
    const { run } = setup({ viewInfo })
    const r = await run(['snapshot'])
    assert.ok(!r.data.snapshot.includes('loc='))
    for (const row of ROWS.slice(0, 10)) assert.ok(r.data.snapshot.includes(row.line), row.line) // 줄 글이 그대로(맨 끝 화면 밖 줄은 자르기 쪽 일)
  }
})

test('--full 에서도 loc 가 붙는다(쪽 전체)', async () => {
  const { run } = setup()
  const r = await run(['snapshot', '--full'])
  assert.equal(locOf(r.data.snapshot, 1), 'href:/one')
})

test('받기: loc=href·css·role 은 엔진이 아는 꼴로 바뀌어 간다(손으로 적은 기대)', async () => {
  const cases = [
    [['click', 'loc=href:/one'], ['click', 'a[href="/one"]']],
    [['fill', 'loc=css:input[name="q"]', 'hello'], ['fill', 'input[name="q"]', 'hello']],
    [['hover', 'loc=css:#b1'], ['hover', '#b1']],
    [['click', 'loc=role:button[name="Save"]'], ['find', 'role', 'button', 'click', '--name', 'Save', '--exact']],
  ]
  for (const [given, want] of cases) {
    const { run, acts } = setup()
    const r = await run(given)
    assert.equal(r.ok, true, JSON.stringify(r))
    assert.deepEqual(acts(), [want], given.join(' '))
  }
})

test('받기: 못 바꾸는 꼴(빈 값·모르는 종류·role 에 못 쓰는 동작·loc 못 쓰는 명령)은 엔진에 닿기 전 usage 한 줄', async () => {
  for (const given of [['click', 'loc=href:'], ['click', 'loc=foo:bar'], ['click', 'loc=role:button'], ['dblclick', 'loc=role:button[name="x"]'], ['open', 'loc=href:/x'], ['click', 'loc=css:-x']]) {
    const { run, acts } = setup()
    const r = await run(given)
    assert.equal(r.ok, false, given.join(' '))
    assert.equal(r.code, 'usage', given.join(' '))
    assert.match(r.error, /loc=/)
    assert.deepEqual(acts(), [], `엔진에 동작이 갔다: ${given.join(' ')}`)
  }
})

test('바꾼 뒤 인자로 검사: 비밀번호 칸을 가리키는 loc 로 fill 하면 secret_input, 엔진 fill 0회', async () => {
  const pw = { count: 1, focused: false, values: [PWVAL] }
  // loc=css → fill <CSS>: 칸 종류를 엔진에 물어 password 면 거절
  let t = setup({ passwordInfo: pw, attrType: 'password' })
  let r = await t.run(['fill', 'loc=css:input[name="pw"]', 'x'])
  assert.equal(r.code, 'secret_input', JSON.stringify(r))
  assert.ok(!t.acts().some((a) => a[0] === 'fill'))
  // loc=role → find role … fill: 비밀번호 칸이 있는 탭에서는 통째로 거절
  t = setup({ passwordInfo: pw })
  r = await t.run(['fill', 'loc=role:textbox[name="Pass"]', 'x'])
  assert.equal(r.code, 'secret_input', JSON.stringify(r))
  assert.deepEqual(t.acts(), [])
  // 일반 칸이면 지나간다
  t = setup({ passwordInfo: pw, attrType: 'text' })
  r = await t.run(['fill', 'loc=css:input[name="q"]', 'x'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(t.acts(), [['fill', 'input[name="q"]', 'x']])
})

test('바꾼 뒤 인자로 검사: 사람 차례(human_turn)·대화 상자(dialog_open)는 엔진 전에 거절', async () => {
  for (const given of [['click', 'loc=href:/one'], ['click', 'loc=role:button[name="Save"]'], ['fill', 'loc=css:input[name="q"]', 'x']]) {
    let t = setup({ humanTurn: { reason: 'login', before: 'http://x/' } })
    let r = await t.run(given)
    assert.equal(r.code, 'human_turn', given.join(' '))
    assert.deepEqual(t.acts(), [])
    t = setup({ dialog: { type: 'alert', message: 'm' } })
    r = await t.run(given)
    assert.equal(r.code, 'dialog_open', given.join(' '))
    assert.deepEqual(t.acts(), [])
  }
})

test('바꾼 뒤 인자로 검사: 로그인한 탭은 바뀐 꼴로 분류표를 본다(find role 은 허용, 모르는 옵션은 strict_tab)', async () => {
  let t = setup({ strict: true })
  let r = await t.run(['click', 'loc=role:button[name="Save"]'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(t.acts(), [['find', 'role', 'button', 'click', '--name', 'Save', '--exact']])
  t = setup({ strict: true })
  r = await t.run(['click', 'loc=css:#b1', '--no-such-option'])
  assert.equal(r.code, 'strict_tab', JSON.stringify(r))
  assert.deepEqual(t.acts(), [])
  t = setup({ strict: true })
  r = await t.run(['click', 'loc=href:/one'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(t.acts(), [['click', 'a[href="/one"]']])
})
