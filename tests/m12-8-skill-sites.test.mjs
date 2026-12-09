// M12-8 (재현 이관) skill-sites — M12-7 리뷰 must 2: `mab skill` 이 앱 없이 디스크의 사이트 이름 목록을 직접 출력한다(관문을 안 지남).
// 지금 실패해야 함: 앱이 꺼진 채 `mab skill` 출력에 합성 사이트 이름이 나옴.
// 지금도 통과해야 함(대조): 앱 없이도 skill 본문은 나온다.
// 앱을 띄우지 않는다. 임시 MAB_HOME·임시 소켓 폴더만 쓴다. HOME 은 바꾸지 않는다.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'a128-'))
const sock = fs.mkdtempSync('/tmp/a128s-')
test.after(() => { fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(sock, { recursive: true, force: true }) })
fs.mkdirSync(path.join(home, 'sites'), { mode: 0o700 })
fs.writeFileSync(path.join(home, 'sites', 'demo-site-x.md'), '합성 안내\n', { mode: 0o600 })
const skill = () => spawnSync(process.execPath, [path.join(root, 'bin/mab.mjs'), 'skill'], { env: { ...process.env, MAB_HOME: home, MAB_ENGINE_SOCKET_DIR: sock }, encoding: 'utf8' })

test('대조: 앱 없이도 skill 본문은 나온다', () => {
  const r = skill()
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.length > 500, `본문이 짧음 ${r.stdout.length}`)
})
test('앱이 꺼져 있으면 skill 출력에 디스크의 사이트 이름이 없다', () => {
  const r = skill()
  assert.ok(!r.stdout.includes('demo-site-x'), '관문을 안 지난 사이트 이름이 출력됨')
})
