// S5: mab skill 은 8KB 이하이고, 처음 보는 에이전트가 쓸 명령을 모두 적는다. 앱 없이도 나온다.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mab.mjs')

test('mab skill: 8KB 이하, 앱 없이 종료 코드 0, 핵심 낱말', async () => {
  const r = await new Promise((res) => execFile(process.execPath, [BIN, 'skill'], { env: { ...process.env, MAB_HOME: '/nonexistent-mab' } }, (e, stdout) => res({ code: e?.code ?? 0, stdout })))
  assert.equal(r.code, 0)
  assert.ok(Buffer.byteLength(r.stdout) <= 8192, `${Buffer.byteLength(r.stdout)}바이트`)
  for (const w of ['mab js', 'newSpace', 'finish', 'receipt', 'popups', 'acceptDialog', 'download(', 'upload(', 'frame(', 'fetch(', 'waitForURL', 'adopt'])
    assert.ok(r.stdout.includes(w), w)
})
