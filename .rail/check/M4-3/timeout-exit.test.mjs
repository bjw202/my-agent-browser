// M4-3 확인: --timeout-ms 한도를 넘기면 "프로세스가" 2초 안에 끝나야 한다(스크립트 안의 일반 타이머·진행 중 요청이 붙잡으면 안 됨).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'bin', 'mab.mjs')
const run = (code, killAfter = 6000) => new Promise((res) => {
  const t = Date.now()
  const c = spawn(process.execPath, [BIN, 'js', '--timeout-ms', '1000', '-e', code], { env: { ...process.env, MAB_HOME: '/nonexistent-mab' } })
  let err = ''
  c.stderr.on('data', (d) => (err += d))
  const k = setTimeout(() => c.kill('SIGKILL'), killAfter)
  c.on('close', (code, sig) => (clearTimeout(k), res({ code, sig, err, ms: Date.now() - t })))
})
test('일반 setTimeout 3초 스크립트: 2초 안에 종료 코드 1', async () => {
  const r = await run('await new Promise(r => setTimeout(r, 3000))')
  assert.equal(r.code, 1)
  assert.ok(r.ms < 2000, `${r.ms}ms 걸림`)
})
test('끝나지 않는 setInterval 스크립트: 2초 안에 종료 코드 1', async () => {
  const r = await run('await new Promise(() => setInterval(() => {}, 1000))')
  assert.equal(r.code, 1, `code=${r.code} sig=${r.sig}`)
  assert.ok(r.ms < 2000, `${r.ms}ms 걸림`)
})
