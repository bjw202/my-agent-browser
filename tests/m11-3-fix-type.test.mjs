// M11-3-fix: 확인 must 1 재현(.rail/check/M11-3/type-chooser.test.mjs 복사 — 원본은 고치지 않음). type(키 입력)도 가로채기를 켠다.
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


test('M11-3 must: type(키 입력, 포커스 간 올리기 단추에 공백·Enter)도 가로채기를 켠다 — 안 켜면 운영체제 파일 창이 뜰 수 있다', async () => {
  const { handle, log } = fake()
  const r = await run(handle, ['type', '#b', ' '])
  assert.deepEqual(log.filter((x) => x === 'begin' || x === 'end'), ['begin', 'end'], 'type 은 CHOOSER_WATCH 에 없다')
})

test('M11-3-fix: type 이 엔진에 가는 동안 가로채기가 켜져 있고 끝난 뒤 닫는다(순서)', async () => {
  const { handle, log } = fake()
  const r = await run(handle, ['type', '#b', 'Enter'])
  assert.equal(r.ok, true)
  assert.deepEqual(log.filter((x) => x === 'begin' || x === 'end' || (Array.isArray(x) && x[0] === 'engine')).map((x) => (Array.isArray(x) ? 'engine' : x)), ['begin', 'engine', 'end'])
})
