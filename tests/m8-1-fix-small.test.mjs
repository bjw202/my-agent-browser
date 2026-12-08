// M8-1-fix nice 둘: ① killDaemon 은 엔진 실행 파일과 이 탭 세션(환경)이 둘 다 명령줄에 있을 때만 끝낸다 ② --timeout 소수는 올림, 1 보다 작으면 쓰는 법 오류.
// 앱 없이 돈다. ① 은 pid 파일에 이 시험이 띄운 잠자는 프로세스의 pid 를 넣고 명령줄 조회만 바꿔 본다(내가 띄운 pid 만 끈다).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Engine, engineBinary } from '../src/main/engine.mjs'
import { parseArgs } from '../src/cli/mab.mjs'

const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('killDaemon: 명령줄에 엔진 경로·세션·소켓 폴더 중 하나라도 어긋나면 끝내지 않고 표지 파일만 치운다', async () => {
  const dir = fs.mkdtempSync('/tmp/m81f-')
  const e = new Engine({ home: fs.mkdtempSync(path.join(os.tmpdir(), 'm81fh-')), socketDir: dir, runId: 'r1' })
  const session = e.sessionOf('t1')
  const victim = spawn('sleep', ['60'], { stdio: 'ignore' })
  try {
    const env = `AGENT_BROWSER_SESSION=${session} AGENT_BROWSER_SOCKET_DIR=${dir}`
    for (const cmd of [`/x/my-agent-browser/y sh -c ${session} ${env}`, `${engineBinary()} AGENT_BROWSER_SESSION=other AGENT_BROWSER_SOCKET_DIR=${dir}`, `${engineBinary()} ${env.split(' ')[0]}`, `${engineBinary()} AGENT_BROWSER_SESSION=${session} AGENT_BROWSER_SOCKET_DIR=/tmp/elsewhere`, `/Users/x/my-agent-browser/agent-browser/zzz ${env}`]) {
      fs.writeFileSync(path.join(dir, `${session}.pid`), String(victim.pid))
      fs.writeFileSync(path.join(dir, `${session}.sock`), '')
      e.commandOf = async () => cmd
      assert.equal(await e.killDaemon('t1'), false, cmd)
      assert.ok(alive(victim.pid), `끝나면 안 되는 프로세스가 끝남: ${cmd}`)
      assert.ok(!fs.existsSync(path.join(dir, `${session}.pid`)) && !fs.existsSync(path.join(dir, `${session}.sock`)), '표지 파일은 치운다')
    }
    // 둘 다 맞으면 끝낸다
    fs.writeFileSync(path.join(dir, `${session}.pid`), String(victim.pid))
    e.commandOf = async () => `${engineBinary()} FOO=1 ${env}`
    assert.equal(await e.killDaemon('t1'), true)
    await sleep(300)
    assert.ok(!alive(victim.pid))
  } finally {
    victim.kill('SIGKILL')
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('--timeout 소수는 올림으로 정수가 되고 1 보다 작으면 쓰는 법 오류', () => {
  const run = (...a) => parseArgs(['--tab', 't1', ...a])
  assert.deepEqual(run('click', '#a', '--timeout', '1500.2').req.args, ['click', '#a', '--timeout', '1501'])
  assert.deepEqual(run('open', 'http://x', '--timeout', '1000').req.args, ['open', 'http://x', '--timeout', '1000'])
  for (const v of ['0.5', '0', '-3']) assert.match(run('click', '#a', '--timeout', v).error ?? '', /쓰는 법/, v)
  // 글자를 넣는 명령의 인자는 건드리지 않는다
  assert.deepEqual(run('fill', '#a', '--timeout', '0.5').req.args, ['fill', '#a', '--timeout', '0.5'])
})
