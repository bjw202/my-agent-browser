// M2-1 확인이 찾은 것의 재현(.rail/check/M2-1/ 에서 복사): 명령 앞 옵션으로 막기 돌아가기, 앱 꺼짐 때 mab js 종료 코드 3.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createHandler } from '../src/main/commands.mjs'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mab.mjs')
function fake() {
  const calls = []
  const tabs = { get: (id) => (id === 't1' ? {} : null), endpointOf: () => 'ws://127.0.0.1:1/' + 'b'.repeat(64), list: () => [], dialogOf: () => null, urlOf: () => 'https://a/', takeReceipt: () => ({}) }
  const engine = { run: async (id, ep, args) => (calls.push(args), { success: true, data: {} }) }
  return { handle: createHandler({ tabs, engine, settleMs: 0 }), calls }
}

test('전역 옵션을 앞에 붙여도 batch·wait --download 는 엔진에 닿지 않아야', async () => {
  for (const args of [['--json', 'batch', 'connect 9222'], ['--json', 'wait', '--download', 'x.pdf']]) {
    const { handle, calls } = fake()
    const r = await handle({ op: 'run', tab: 't1', args })
    assert.equal(calls.length, 0, `엔진에 닿음: ${args.join(' ')}`)
    assert.equal(r.ok, false)
  }
})

test('앱이 꺼져 있으면 mab js 도 종료 코드 3', async () => {
  const home = path.join(os.tmpdir(), 'mab-nohome-m2-1')
  const code = await new Promise((res) => execFile(process.execPath, [BIN, 'js', '-e', 'await tab("t1").title()'], { env: { ...process.env, MAB_HOME: home } }, (e) => res(e?.code ?? 0)))
  assert.equal(code, 3)
})
