// M11-1 확인: 빠진 인자에 바른 꼴(쓰는 법)이 붙어야 하는데, 옵션이 낀 꼴·다른 명령은 빠져나간다. 지금 실패해야 한다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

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
