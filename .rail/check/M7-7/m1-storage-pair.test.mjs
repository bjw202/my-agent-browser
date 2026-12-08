// M7-7 must 1: 저장소 목록에 키 이름이 `key`·`value` 둘뿐이면 값 하나가 그대로 나온다(maskStorageAnswer 가 목록을 단일 항목으로 오인).
// 앱 없이 가짜 탭·가짜 엔진. 값 글자는 이 파일 안의 합성 글자. 약속: 저장소 읽기 답에는 어느 항목의 값도 글자 그대로 나오지 않는다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../../../src/main/commands.mjs'

const EP = `ws://127.0.0.1:49231/${'d'.repeat(64)}`
const S_KEY = 'SYNTHETIC-storage-keyval-71aa'
const S_VAL = 'SYNTHETIC-storage-valval-82bb'
const mk = (answer) => createHandler({ tabs: { get: () => ({}), endpointOf: () => EP, dialogOf: () => null, urlOf: () => 'http://127.0.0.1:9/x', list: () => [], cookieValuesOf: async () => [], allCookieValues: async () => [], takeReceipt: () => ({ popups: [] }) }, engine: { run: async () => answer }, settleMs: 0 })
const count = (r, s) => JSON.stringify(r).split(s).length - 1

test('must 1: storage local 목록(엔진 답 꼴 data.data)에 키 이름이 key·value 둘뿐이어도 두 값 모두 0회', async () => {
  const h = mk({ success: true, data: { data: { key: S_KEY, value: S_VAL } } })
  const r = await h({ op: 'run', tab: 't1', args: ['storage', 'local'] })
  assert.equal(count(r, S_KEY), 0, `key 항목 값이 ${count(r, S_KEY)}회 새어 나옴`)
  assert.equal(count(r, S_VAL), 0, `value 항목 값이 ${count(r, S_VAL)}회 새어 나옴`)
})

test('must 1(리뷰 원문 꼴): 목록 명령인데 답 data 가 { key, value } 둘뿐이어도 두 값 모두 0회', async () => {
  const h = mk({ success: true, data: { key: S_KEY, value: S_VAL } })
  const r = await h({ op: 'run', tab: 't1', args: ['storage', 'session'] })
  assert.equal(count(r, S_KEY), 0, `key 항목 값이 ${count(r, S_KEY)}회 새어 나옴`)
  assert.equal(count(r, S_VAL), 0, `value 항목 값이 ${count(r, S_VAL)}회 새어 나옴`)
})
