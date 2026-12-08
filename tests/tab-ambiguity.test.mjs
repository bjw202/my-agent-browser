// M1-3 리뷰: 남의 탭에 닿을 수 있는 애매한 탭 지정은 거절한다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { blockedReason, createHandler, NEED_TAB } from '../src/main/commands.mjs'

test('엔진의 tab 명령은 엔진에 넘기지 않는다', () => {
  assert.match(blockedReason(['tab']), /mab tab list/)
  assert.match(blockedReason(['tab', 'new']), /mab tab list/)
})

test('소켓에 바로 보낸 tab-close·tab-show 에 탭이 없으면 run 과 같은 문구', async () => {
  const tabs = { get: () => ({}), list: () => [], activate: () => true, close: async () => {} }
  const handle = createHandler({ tabs, engine: {} })
  for (const op of ['tab-close', 'tab-show']) {
    const r = await handle({ op })
    assert.deepEqual([r.ok, r.code, r.error], [false, 'need_tab', NEED_TAB])
  }
})
