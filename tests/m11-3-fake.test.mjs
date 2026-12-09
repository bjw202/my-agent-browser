// M11-3(G9): 가짜 탭·가짜 엔진으로 commands 쪽 약속을 본다 — 가로채기는 쪽을 열 수 있는 에이전트 명령 동안만, 줄 파일 없는 고르기는 code 있는 바른 꼴 오류,
// pick 의 파일 검사는 upload 그대로, 로그인한 탭은 엔진 전 거절. 앱·운영체제 창은 쓰지 않는다(실제 앱은 m11-3-app.test.mjs).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const ENDPOINT = `ws://127.0.0.1:49261/${'d'.repeat(64)}`
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm113f-'))
const good = path.join(dir, 'a.txt')
fs.writeFileSync(good, 'x')
test.after(() => fs.rmSync(dir, { recursive: true, force: true }))

function fake({ opened = [], strict = false, engineFail = false, waitEv = { backendNodeId: 7, mode: 'selectSingle' } } = {}) {
  const log = []
  const tabs = {
    get: (id) => (id === 't1' ? {} : null), endpointOf: () => ENDPOINT, list: () => [], dialogOf: () => null, takeReceipt: () => ({}),
    urlOf: () => 'http://127.0.0.1:9/x', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [],
    ...(strict ? { strictOf: () => true } : {}),
    chooserBegin: async () => (log.push('begin'), { mark: 0 }),
    chooserEnd: async () => (log.push('end'), opened),
    chooserWait: async () => waitEv,
    chooserFill: async (_id, ev, files) => (log.push(['fill', ev.backendNodeId, files]), true),
  }
  const engine = { run: async (_id, _ep, args) => (log.push(['engine', ...args]), engineFail ? Promise.reject(new Error('boom')) : { success: true, data: { ok: 1 } }) }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), log }
}
const run = (h, args, cwd = dir) => h({ op: 'run', tab: 't1', args, cwd })
const engineCalls = (log) => log.filter((x) => Array.isArray(x) && x[0] === 'engine')

test('가: 쪽을 열 수 있는 에이전트 명령(click·dblclick·press·find…click·focus·eval)은 가로채기를 켜고 끝나면 끈다(짝이 맞음)', async () => {
  for (const args of [['click', '#b'], ['dblclick', '#d'], ['press', 'Enter'], ['find', 'text', '올리기', 'click'], ['focus', '#b'], ['eval', '1'], ['keyboard', 'press', 'Enter']]) {
    const { handle, log } = fake()
    const r = await run(handle, args)
    assert.equal(r.ok, true, JSON.stringify([args, r]))
    assert.deepEqual(log.filter((x) => x === 'begin' || x === 'end'), ['begin', 'end'], args.join(' '))
    assert.ok(log.indexOf('begin') < log.findIndex((x) => Array.isArray(x) && x[0] === 'engine'), '엔진 전에 켬')
  }
})

test('나: 엔진이 실패·예외여도 가로채기는 꺼진다(켠 채 남지 않음)', async () => {
  const { handle, log } = fake({ engineFail: true })
  await run(handle, ['click', '#b']).catch(() => null)
  assert.deepEqual(log.filter((x) => x === 'begin' || x === 'end'), ['begin', 'end'])
})

test('다: 읽기 명령(snapshot·get)은 가로채기를 켜지 않는다', async () => {
  const { handle, log } = fake()
  await run(handle, ['get', 'title'])
  await run(handle, ['snapshot', '-i'])
  assert.deepEqual(log.filter((x) => x === 'begin' || x === 'end'), [])
})

test('라: 줄 파일 없이 고르기 창이 열리려 했으면 성공으로 안 치고 code no_file 과 바른 꼴(pick)로 답한다', async () => {
  const { handle } = fake({ opened: [{ backendNodeId: 5, mode: 'selectSingle' }] })
  for (const args of [['click', '#b'], ['dblclick', '#d'], ['press', 'Enter'], ['find', 'text', '올리기', 'click']]) {
    const r = await run(handle, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'no_file')
    assert.match(r.error, /쓰는 법: mab --tab <id> pick <누를 곳> <파일>/)
    assert.match(r.error, /창을 띄우지 않고 취소/)
  }
})

test('마: pick 은 한 번 눌러 가로챈 input 에 정한 파일(절대 경로)을 넣고 이름만 답한다', async () => {
  const { handle, log } = fake()
  const r = await run(handle, ['pick', '#b', 'a.txt'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.data.picked, ['a.txt'])
  assert.deepEqual(engineCalls(log), [['engine', 'click', '#b']])
  assert.deepEqual(log.find((x) => x[0] === 'fill'), ['fill', 7, [good]])
  assert.deepEqual(log.filter((x) => x === 'begin' || x === 'end'), ['begin', 'end'])
  assert.ok(!JSON.stringify(r).includes(dir), '답에 폴더 경로가 없음')
})

test('바: pick 이 눌렀는데 고르기가 안 열리면 no_chooser, 파일 하나만 받는 곳에 둘을 주면 usage 이고 아무것도 넣지 않는다', async () => {
  let f = fake({ waitEv: null })
  let r = await run(f.handle, ['pick', '#n', 'a.txt'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'no_chooser')
  assert.ok(!f.log.some((x) => x[0] === 'fill'))
  f = fake()
  fs.writeFileSync(path.join(dir, 'b.txt'), 'y')
  r = await run(f.handle, ['pick', '#b', 'a.txt', 'b.txt'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'usage')
  assert.match(r.error, /쓰는 법: mab --tab <id> pick/)
  assert.ok(!f.log.some((x) => x[0] === 'fill'))
  f = fake({ waitEv: { backendNodeId: 8, mode: 'selectMultiple' } })
  r = await run(f.handle, ['pick', '#b', 'a.txt', 'b.txt'])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.data.picked, ['a.txt', 'b.txt'])
})

test('사: pick 의 파일 검사는 upload 그대로 — 없는 파일·폴더·빈 이름·파일 없음은 엔진도 가로채기도 부르기 전에 거절', async () => {
  for (const [args, re] of [
    [['pick', '#b', 'nope.txt'], /올릴 파일이 없습니다/],
    [['pick', '#b', dir], /폴더임/],
    [['pick', '#b', ''], /빈 문자열/],
  ]) {
    const { handle, log } = fake()
    const r = await run(handle, args)
    assert.equal(r.ok, false, args.join(' '))
    assert.equal(r.code, 'usage')
    assert.match(r.error, re)
    assert.deepEqual(log, [], '아무것도 부르지 않음')
  }
  const { handle, log } = fake()
  const r = await run(handle, ['pick', '#b'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'usage')
  assert.match(r.error, /쓰는 법: mab --tab t1 pick <누를 곳> <파일>/)
  assert.deepEqual(log, [])
  // 상대 경로는 부른 쪽 폴더(cwd) 기준(upload 와 같음)
  const ok = await run(fake().handle, ['pick', '#b', 'a.txt'], dir)
  assert.equal(ok.ok, true)
  const lost = await run(fake().handle, ['pick', '#b', 'a.txt'], os.tmpdir())
  assert.equal(lost.ok, false)
})

test('아: 로그인한 탭(strict)에서 pick 은 엔진·가로채기 전에 strict_tab 으로 거절', async () => {
  const { handle, log } = fake({ strict: true })
  const r = await run(handle, ['pick', '#b', 'a.txt'])
  assert.equal(r.ok, false)
  assert.equal(r.code, 'strict_tab')
  assert.deepEqual(engineCalls(log), [])
  assert.ok(!log.includes('begin'))
  assert.ok(!log.some((x) => x[0] === 'fill'))
})
