// M1-1 확인: --tab 을 빈 값·공백·꼬리로 줄 때 CLI 가 앱에 닿기 전에 종료 코드 2 와 한 줄로 거절하는지.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
const BIN = path.resolve('bin/mab.mjs')
const LINE = 'mab: 어느 탭인지 --tab <id>로 적으세요 (열린 탭 보기: mab tab list)\n'
const run = (argv) => new Promise((res) => execFile(process.execPath, [BIN, ...argv], { env: { ...process.env, MAB_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'mab-c-')) } }, (e, so, se) => res({ code: e?.code ?? 0, se })))
for (const argv of [['--tab=', 'get', 'title'], ['get', 'title', '--tab'], ['get', 'title', '--tab='], ['tab'], ['--session', 'x', 'get', 'title']])
  test(argv.join(' '), async () => { const r = await run(argv); assert.equal(r.code, 2); assert.equal(r.se, LINE) })
