// M11-1-fix: 빠진 인자 거절 + 쓰는 법(확인 must 1 재현, .rail/check/M11-1/missing-arg-bypass.test.mjs 를 복사)
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

const EP = 'ws://127.0.0.1:49261/' + 'c'.repeat(64)
function handler() {
  const tabs = { get: (id) => (id === 't1' ? {} : null), endpointOf: () => EP, list: () => [], dialogOf: () => null, takeReceipt: () => ({}), urlOf: () => 'http://127.0.0.1:9/', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [] }
  const engine = { run: async () => ({ success: true, data: {} }) } // 엔진까지 오면 성공으로 통과해 버린다(= 앱이 막지 못함)
  return createHandler({ tabs, engine, settleMs: 0 })
}
const BAD = [
  ['click', '--timeout', '5000'], // 선택자 없음, --timeout 이 위치 인자로 셈
  ['open', '--timeout', '5000'], // 주소 없음
  ['fill', '#x', '--timeout', '5000'], // 글 없음
  ['select', '#a', '--timeout', '5000'],
  ['click', '--new-tab'], // 선택자 없음
  ['hover'], ['press'], ['get'], ['check'], ['type', '#a'], // 빠진 인자(엔진은 "Missing arguments" 영어 글만)
]
for (const args of BAD) {
  test(`빠진 인자 거절 + 쓰는 법: ${args.join(' ')}`, async () => {
    const r = await handler()({ op: 'run', tab: 't1', args })
    assert.equal(r.ok, false, '엔진까지 가 버렸다')
    assert.equal(r.code, 'usage')
    assert.match(r.error, /쓰는 법: mab/)
  })
}

// nice: 값 없는 --timeout 은 쓰는 법, 숫자 아닌 값은 되울리지 않는다(관문 밖 글), 줄바꿈 든 대화 상자 글도 오류는 한 줄이고 안내가 끝에 남는다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { main } from '../src/cli/mab.mjs'
import { startServer } from '../src/main/server.mjs'

async function cli(handle, argv) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm111f-'))
  const srv = await startServer(handle, { socketPath: path.join(home, 'mab.sock') })
  const was = process.env.MAB_HOME
  process.env.MAB_HOME = home
  const c = { out: '', err: '' }
  try {
    const code = await main(argv, { out: { write: (x) => (c.out += x) }, err: { write: (x) => (c.err += x) } })
    return { code, stderr: c.err }
  } finally {
    if (was === undefined) delete process.env.MAB_HOME
    else process.env.MAB_HOME = was
    srv.close()
    fs.rmSync(home, { recursive: true, force: true })
  }
}
test('명령줄: 빠진 인자는 종료 코드 2 + 한 줄 쓰는 법 + [usage] (옵션이 껴도)', async () => {
  for (const argv of [['click', '--timeout', '5000'], ['hover'], ['type', '#a'], ['open', 'http://x', '--timeout']]) {
    const r = await cli(handler(), ['--tab', 't1', ...argv])
    assert.equal(r.code, 2, argv.join(' '))
    assert.equal(r.stderr.split('\n').length, 2, argv.join(' '))
    assert.match(r.stderr, /쓰는 법:/)
    assert.match(r.stderr.trimEnd(), /\[usage\]$/)
  }
})
test('--timeout abc: 사용자 글을 되울리지 않는다', async () => {
  const r = await cli(handler(), ['--tab', 't1', 'open', 'http://x', '--timeout', 'abcSECRETxyz'])
  assert.equal(r.code, 2)
  assert.ok(!r.stderr.includes('abcSECRETxyz'))
  assert.match(r.stderr, /숫자/)
})
test('줄바꿈 든 대화 상자 글: 오류는 한 줄, 끝에 dialog accept 안내와 [dialog_open …]', async () => {
  const tabs = { get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => ({ type: 'alert', message: '첫 줄\n둘째 줄\r\n셋째 ' + 'z'.repeat(200) }), takeReceipt: () => ({}), urlOf: () => 'http://127.0.0.1:9/', isLoading: () => false, commitCountOf: () => 0, cookieValuesOf: async () => [], allCookieValues: async () => [] }
  const h = createHandler({ tabs, engine: { run: async () => ({ success: true, data: {} }) }, settleMs: 0 })
  const r = await cli(h, ['--tab', 't1', 'get', 'title'])
  assert.equal(r.code, 1)
  assert.equal(r.stderr.split('\n').length, 2, '한 줄')
  assert.match(r.stderr, /첫 줄 둘째 줄 셋째 /)
  assert.match(r.stderr, /dialog accept 또는 dialog dismiss \[dialog_open dialog=alert\]\n$/)
})
