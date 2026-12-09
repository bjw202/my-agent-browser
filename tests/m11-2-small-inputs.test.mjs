// M11-2: 작은 입력 셋 — ControlOrMeta(G24), select --index·항목 목록(G25), screenshot --clip(G44)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { controlOrMetaKey, needsSelectAllAssist, resolveControlOrMeta } from '../src/main/paths.mjs'

const EP = `ws://127.0.0.1:49262/${'d'.repeat(64)}`
const OPTS = [
  { i: 0, value: 'r', text: 'Red', disabled: false },
  { i: 1, value: 'g', text: 'Green', disabled: false },
  { i: 2, value: 'b', text: 'Blue', disabled: false },
]
function rig({ strict = false, pw = false, options = OPTS, cookie = null } = {}) {
  const calls = []
  const probes = { select: 0, clip: 0 }
  const engine = {
    run: async (id, ep, args) => {
      calls.push(args)
      if (args[0] === 'get' && args[1] === 'attr') return { success: true, data: { value: args[3] === 'type' ? (pw ? 'password' : 'text') : args[3] === 'id' ? 'sel' : '' } }
      return { success: true, data: {} }
    },
    killDaemon: async () => {},
  }
  const tabs = {
    get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, takeReceipt: () => ({}), urlOf: () => 'http://127.0.0.1:9/', isLoading: () => false, commitCountOf: () => 0,
    cookieValuesOf: async () => (cookie ? [cookie] : []), allCookieValues: async () => (cookie ? [cookie] : []),
    strictOf: () => strict,
    selectOptionsOf: async (id, sel, o) => (probes.select++, { n: 1, total: options.length, items: options.slice(0, o?.limit ?? 30) }),
    clipCaptureOf: async (id, clip) => (probes.clip++, clip.x + clip.width > 800 ? { out: { w: 800, h: 600 } } : { png: Buffer.from('PNGDATA') }),
  }
  if (pw) {
    tabs.passwordInfo = async () => ({ count: 1, values: [], focused: true, frames: [] })
    tabs.sawPasswordOf = () => true
    tabs.focusPlainOf = async () => false
  }
  return { calls, probes, h: createHandler({ tabs, engine, settleMs: 0 }) }
}
const run = (h, args) => h({ op: 'run', tab: 't1', args })
const sends = (calls, cmd) => calls.filter((a) => a[0] === cmd)

test('가: ControlOrMeta 는 paths.mjs 한 곳에서 맥 Meta·그 밖 Control, 조합과 + 키도 지킨다', () => {
  assert.equal(controlOrMetaKey('darwin'), 'Meta')
  assert.equal(controlOrMetaKey('linux'), 'Control')
  assert.equal(resolveControlOrMeta('ControlOrMeta+a', 'darwin'), 'Meta+a')
  assert.equal(resolveControlOrMeta('ControlOrMeta+Shift+a', 'win32'), 'Control+Shift+a')
  assert.equal(resolveControlOrMeta('ControlOrMeta++', 'darwin'), 'Meta++')
  assert.equal(resolveControlOrMeta('Shift+ControlOrMeta+a', 'darwin'), 'Shift+Meta+a')
  assert.equal(resolveControlOrMeta('Enter', 'darwin'), 'Enter')
  assert.equal(resolveControlOrMeta('ControlOrMetaX+a', 'darwin'), 'ControlOrMetaX+a', '낱말 일부는 건드리지 않는다')
})

test('가: press·key·keydown·keyup 모두 엔진에는 바뀐 키 이름이 간다', async () => {
  const want = controlOrMetaKey()
  for (const cmd of ['press', 'key', 'keydown', 'keyup']) {
    const { calls, h } = rig()
    const r = await run(h, [cmd, 'ControlOrMeta+Shift+a'])
    assert.equal(r.ok, true, cmd)
    const sent = sends(calls, cmd)
    assert.equal(sent.length, 1, cmd)
    assert.equal(sent[0][1], `${want}+Shift+a`, cmd)
    assert.ok(!calls.some((a) => a.some((x) => /ControlOrMeta/.test(String(x)))), '바꾸기 전 이름이 엔진에 가면 안 됨')
  }
})

test('가: 비밀번호 칸에 초점이 있으면 ControlOrMeta 조합도 엔진 전 거절(바뀌기 전 이름으로 우회 안 됨)', async () => {
  for (const cmd of ['press', 'key', 'keydown', 'keyup']) {
    const { calls, h } = rig({ pw: true })
    const r = await run(h, [cmd, 'ControlOrMeta+a'])
    assert.equal(r.ok, false, cmd)
    assert.match(r.code, /secret_input|secret_unreadable/)
    assert.equal(sends(calls, cmd).length, 0, `${cmd}: 엔진에 입력이 감`)
  }
})

test('나: select --index N 은 N 번째 항목의 값으로 엔진 select 를 부르고 --index 는 엔진에 안 간다', async () => {
  const { calls, h } = rig()
  const r = await run(h, ['select', '#color', '--index', '2'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(sends(calls, 'select'), [['select', '#color', 'b']])
  const r0 = await run(h, ['select', '#color', '--index=0'])
  assert.equal(r0.ok, true)
  assert.deepEqual(sends(calls, 'select').at(-1), ['select', '#color', 'r'])
})

test('나: 순번이 범위 밖·잘못된 꼴이면 아무것도 고르지 않고 항목 목록(순번·값·글)과 code', async () => {
  const { calls, h } = rig()
  const r = await run(h, ['select', '#color', '--index', '9'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'no_option')
  assert.match(r.error, /\[0\] 값 r "Red"/)
  assert.match(r.error, /\[2\] 값 b "Blue"/)
  assert.match(r.error, /다시: mab --tab t1 select/)
  assert.equal(sends(calls, 'select').length, 0)
  for (const bad of [['select', '#color', '--index', '-1'], ['select', '#color', '--index', 'x'], ['select', '#color', '--index'], ['select', '--index', '1'], ['select', '#color', 'r', '--index', '1']]) {
    const b = await run(h, bad)
    assert.equal(b.ok, false, bad.join(' '))
    assert.equal(b.code, 'usage', bad.join(' '))
    assert.match(b.error, /쓰는 법: mab/)
  }
  assert.equal(sends(calls, 'select').length, 0)
})

test('나: 없는 값·글은 엔진에 보내지 않고 항목 목록, 있는 값·글은 그대로 엔진으로', async () => {
  const { calls, h } = rig()
  const r = await run(h, ['select', '#color', 'Purple'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'no_option')
  assert.match(r.error, /Purple/)
  assert.match(r.error, /Green/)
  assert.equal(sends(calls, 'select').length, 0)
  assert.equal((await run(h, ['select', '#color', 'Green'])).ok, true) // 보이는 글
  assert.equal((await run(h, ['select', '#color', 'b'])).ok, true) // 값
  assert.equal(sends(calls, 'select').length, 2)
})

test('나: 긴 목록은 앞 20개와 "더 있음", 글은 80자로 자른다', async () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ i, value: `v${i}`, text: i === 0 ? 'L'.repeat(200) : `T${i}`, disabled: false }))
  const { h } = rig({ options: many })
  const r = await run(h, ['select', '#color', '--index', '99'])
  assert.equal(r.code, 'no_option')
  assert.match(r.error, /항목 60개/)
  assert.match(r.error, /\[19\] /)
  assert.doesNotMatch(r.error, /\[20\] /)
  assert.match(r.error, /더 있음/)
  assert.ok(!r.error.includes('L'.repeat(100)), '글이 80자로 잘리지 않음')
  const far = await run(h, ['select', '#color', '--index', '45'])
  assert.equal(far.ok, true, '스무 개 밖 순번도 고를 수 있다')
})

test('나: 항목 목록은 출력 관문을 지난다(쿠키 값이 항목 글에 있으면 가려진다)', async () => {
  const cookie = 'SESSIONTOKEN-abcdef123456'
  const { h } = rig({ cookie, options: [{ i: 0, value: 'a', text: `tok ${cookie}`, disabled: false }] })
  const r = await run(h, ['select', '#color', '--index', '5'])
  assert.equal(r.code, 'no_option')
  assert.ok(!r.error.includes(cookie), r.error)
})

test('나: 읽는 길은 select 요소의 option 만(입력 칸 value 를 읽는 길이 없음)', async () => {
  const src = fs.readFileSync(new URL('../src/main/tabs.mjs', import.meta.url), 'utf8')
  const body = src.slice(src.indexOf('async selectOptionsOf'), src.indexOf('async clipCaptureOf'))
  assert.match(body, /instanceof HTMLSelectElement/)
  assert.ok(!/el\.value|\.type ===|password/i.test(body.replace(/o\.value/g, '')), 'select 밖 value 를 읽는 코드가 있다')
})

test('로그인한 탭: select --index·screenshot --clip 은 엔진 전 strict_tab (읽는 길도 안 부름)', async () => {
  for (const args of [['select', '#color', '--index', '1'], ['screenshot', '--clip', '0,0,100,50'], ['screenshot', '--clip=0,0,100,50', '/tmp/x.png']]) {
    const { calls, probes, h } = rig({ strict: true })
    const r = await run(h, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'strict_tab', args.join(' '))
    assert.equal(calls.filter((a) => a[0] === 'select' || a[0] === 'screenshot').length, 0)
    assert.equal(probes.select + probes.clip, 0)
  }
})

test('다: screenshot --clip 은 절대 경로에 그림 파일을 쓰고 엔진은 안 부른다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm112-'))
  try {
    const { calls, probes, h } = rig()
    const file = path.join(dir, 'a.png')
    const r = await run(h, ['screenshot', '--clip', '0,0,100,50', file])
    assert.equal(r.ok, true, JSON.stringify(r))
    assert.equal(r.data.path, file)
    assert.equal(fs.readFileSync(file, 'utf8'), 'PNGDATA')
    assert.equal(calls.filter((a) => a[0] === 'screenshot').length, 0)
    assert.equal(probes.clip, 1)
    const r2 = await run(h, ['screenshot', '--clip=1.5,2,30,40'])
    assert.equal(r2.ok, true)
    assert.ok(path.resolve(r2.data.path).startsWith(path.resolve(os.tmpdir())), '경로 없으면 임시 폴더')
    fs.rmSync(r2.data.path, { force: true })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('다: 상대 경로·0·음수·너비 없음·화면 밖·함께 못 쓰는 옵션은 usage + 바른 꼴, 찍지 않는다', async () => {
  const { probes, h } = rig()
  for (const args of [
    ['screenshot', '--clip', '0,0,100,50', 'rel.png'], ['screenshot', '--clip', '0,0,0,50'], ['screenshot', '--clip', '-1,0,10,10'], ['screenshot', '--clip', '0,0,10'],
    ['screenshot', '--clip', 'a,b,c,d'], ['screenshot', '--clip'], ['screenshot', '--clip', '0,0,10,10', '--full'], ['screenshot', '--clip', '0,0,10,10', '#el', '/tmp/q.png'],
    ['screenshot', '--clip', '700,0,200,50'],
  ]) {
    const r = await run(h, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'usage', args.join(' '))
    assert.match(r.error, /쓰는 법: mab --tab t1 screenshot --clip/, args.join(' '))
  }
  assert.equal(probes.clip, 1, '화면 밖 한 번만 읽는 곳까지 갔다')
})

test('mab skill 에 세 줄이 있고 8192바이트 안', async () => {
  const { skillText } = await import('../src/cli/skill.mjs').then((m) => ({ skillText: m.SKILL ?? m.skill ?? m.default ?? Object.values(m).find((v) => typeof v === 'string') }))
  assert.ok(typeof skillText === 'string')
  assert.match(skillText, /ControlOrMeta/)
  assert.match(skillText, /--index/)
  assert.match(skillText, /--clip/)
  assert.ok(Buffer.byteLength(skillText) <= 8192, String(Buffer.byteLength(skillText)))
})

test('가: 맥에서 Meta+a 는 엔진 성공 뒤 앱이 selectAll 을 한 번 더 건다(실제 앱에서 엔진 키만으로는 전체 선택이 안 됨), 그 밖은 안 건다', async () => {
  assert.equal(needsSelectAllAssist('Meta+a', 'darwin'), true)
  assert.equal(needsSelectAllAssist('Meta+a', 'linux'), false)
  assert.equal(needsSelectAllAssist('Control+a', 'darwin'), false)
  assert.equal(needsSelectAllAssist('Meta+Shift+a', 'darwin'), false)
  const { h, calls } = rig()
  let n = 0
  // rig 의 탭에 selectAllOf 를 끼우려고 핸들러를 다시 만든다
  const tabs = { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, takeReceipt: () => ({}), urlOf: () => 'http://127.0.0.1:9/', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [], selectAllOf: async () => { n++; return true } }
  const hh = createHandler({ tabs, engine: { run: async () => ({ success: true, data: {} }), killDaemon: async () => {} }, settleMs: 0 })
  assert.equal((await run(hh, ['press', 'ControlOrMeta+a'])).ok, true)
  assert.equal(n, needsSelectAllAssist(`${controlOrMetaKey()}+a`) ? 1 : 0)
  await run(hh, ['press', 'Enter'])
  await run(hh, ['keydown', 'ControlOrMeta+a'])
  assert.equal(n, needsSelectAllAssist(`${controlOrMetaKey()}+a`) ? 1 : 0, 'Enter·keydown 은 걸지 않는다')
  void h; void calls
})
