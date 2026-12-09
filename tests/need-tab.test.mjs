// S2 / D-03(A): --tab 없는 탭 명령은 CLI 와 앱 양쪽에서 종료 코드 2 와 한 줄 문구로 거절된다.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createHandler, NEED_TAB } from '../src/main/commands.mjs'
import { startServer } from '../src/main/server.mjs'

const LINE = '어느 탭인지 --tab <id>로 적으세요 (열린 탭 보기: mab tab list)'
const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mab.mjs')

test('문구는 기획서 S2 그대로다', () => {
  assert.equal(NEED_TAB, LINE)
})

test('앱 쪽: 탭을 적지 않은 run 은 지금 탭이 있어도 엔진을 부르지 않고 need_tab', async () => {
  const calls = []
  const tabs = { activeId: 't1', get: () => ({}), endpointOf: () => 'ws://127.0.0.1:1/' + 'a'.repeat(64), list: () => [] }
  const handle = createHandler({ tabs, engine: { run: async (...a) => (calls.push(a), { success: true, data: {} }) } })
  for (const tab of [undefined, null, '', '  ']) {
    const r = await handle({ op: 'run', tab, args: ['get', 'title'] })
    assert.deepEqual([r.ok, r.code, r.error], [false, 'need_tab', LINE])
  }
  assert.equal(calls.length, 0)
})

test('CLI: --tab 없는 명령은 앱에 닿기 전에 종료 코드 2 와 한 줄', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-nt-'))
  for (const argv of [['get', 'title'], ['click', 'li.next a'], ['--session', 'A', 'snapshot'], ['--tab', '', 'get', 'title']]) {
    const r = await new Promise((res) =>
      execFile(process.execPath, [BIN, ...argv], { env: { ...process.env, MAB_HOME: home } }, (e, stdout, stderr) => res({ code: e?.code ?? 0, stdout, stderr })))
    assert.equal(r.code, 2, argv.join(' '))
    assert.equal(r.stderr, `mab: ${LINE} [need_tab]\n`)
  }
})

test('CLI: 앱이 need_tab 으로 답해도 종료 코드 2 와 같은 한 줄', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-nt-'))
  const srv = await startServer(async () => ({ ok: false, code: 'need_tab', error: LINE }), { socketPath: path.join(home, 'mab.sock') })
  t.after(() => srv.close())
  const r = await new Promise((res) =>
    execFile(process.execPath, [BIN, '--tab', 't1', 'get', 'title'], { env: { ...process.env, MAB_HOME: home } }, (e, stdout, stderr) => res({ code: e?.code ?? 0, stderr })))
  assert.equal(r.code, 2)
  assert.equal(r.stderr, `mab: ${LINE} [need_tab]\n`)
})
