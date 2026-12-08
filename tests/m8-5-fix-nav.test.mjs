// M8-5-fix: 나가기 전 확인을 건 쪽에서 reload·back·forward 가 1초 안에 leave_blocked(재현 .rail/check/M8-5/reload-leave 를 옮김),
// 링크 click 이 막히면 성공 답 + 영수증 leaveBlocked. 진짜 앱(시험 모드·조용한 모드·임시 자리), 흉내 사이트만.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
test('진짜 앱: reload·back·forward 는 1초 안 leave_blocked, 링크 click 은 ok + receipt.leaveBlocked', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'm85f-'))
  const sockDir = fs.mkdtempSync('/tmp/m85fs-')
  assert.ok(home.startsWith(os.tmpdir()) && sockDir.startsWith('/tmp/m85fs-') && !sockDir.startsWith('/tmp/mab-ab-'))
  process.env.MAB_HOME = home
  process.env.MAB_ENGINE_SOCKET_DIR = sockDir
  const { send } = await import(path.join(root, 'src/cli/mab.mjs'))
  const { startSim } = await import(path.join(root, 'scripts/intranet-sim/server.mjs'))
  const sim = await startSim()
  const app = spawn(path.join(root, 'node_modules/.bin/electron'), ['.'], { cwd: root, env: { ...process.env, MAB_TEST_MODE: '1', MAB_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  try {
    for (let i = 0; i < 80 && !log.includes('준비됨'); i++) await sleep(250)
    assert.ok(log.includes('준비됨'), log.slice(-200))
    const c = await send({ op: 'tab-create', url: `${sim.app}/slow/leave` })
    const tab = c.data.id
    await sleep(400)
    const R = (args) => send({ op: 'run', tab, args })
    // 앞으로 갈 기록을 만든다(확인이 안 걸린 때 다른 쪽으로 갔다가 back)
    await R(['open', `${sim.app}/slow/fast`])
    await R(['back'])
    await sleep(400)
    await R(['fill', '#f', '메모 합성'])
    const url0 = (await R(['get', 'url'])).data?.url
    const ms = {}
    for (const args of [['reload'], ['back'], ['forward']]) {
      const t0 = Date.now()
      const r = await R(args)
      ms[args[0]] = Date.now() - t0
      assert.equal(r.code, 'leave_blocked', `${args[0]} ${JSON.stringify(r)}`)
      assert.equal(r.ok, false)
      assert.ok(ms[args[0]] < 1000, `${args[0]} ${ms[args[0]]}ms`)
    }
    console.log('leave_blocked 걸린 밀리초', JSON.stringify(ms))
    assert.equal((await R(['get', 'url'])).data?.url, url0)
    assert.equal((await R(['get', 'value', '#f'])).data?.value ?? (await R(['get', 'value', '#f'])).data?.result, '메모 합성')
    // 링크 click: 성공 답은 그대로, 영수증에만 막힘 한 줄. 쪽은 그대로.
    await R(['eval', `document.body.insertAdjacentHTML('beforeend','<a id="lk" href="/slow/fast">다른 쪽</a>')`])
    const click = await R(['click', '#lk'])
    console.log('click 답', JSON.stringify(click))
    assert.equal(click.ok, true, JSON.stringify(click))
    assert.equal(click.data?.receipt?.leaveBlocked, true, JSON.stringify(click))
    assert.equal((await R(['get', 'url'])).data?.url, url0)
    // 막힘이 없는 click 에는 leaveBlocked 가 없다
    const plain = await R(['click', '#arm'])
    assert.equal(plain.ok, true)
    assert.equal(plain.data?.receipt?.leaveBlocked, undefined, JSON.stringify(plain))
    await send({ op: 'tab-close', tab })
  } finally {
    app.kill('SIGTERM')
    await sleep(2500)
    if (app.exitCode === null) app.kill('SIGKILL')
    await sim.close()
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(sockDir, { recursive: true, force: true })
  }
})
