// M12-5 확인: sites/<이름>.md 가 FIFO(특수 파일)이면 앱 처리기가 open 에서 멈추지 않아야 한다.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
test('FIFO 안내 이름은 멈추지 않고 거절된다', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'c125f-'))
  const sites = path.join(home, 'sites')
  fs.mkdirSync(sites, { mode: 0o700 })
  execFileSync('mkfifo', [path.join(sites, 'pipe.md')])
  const script = `
    process.env.MAB_HOME=${JSON.stringify(home)}
    const { createHandler } = await import(${JSON.stringify(path.join(root, 'src/main/commands.mjs'))})
    const h = createHandler({ tabs:{list:()=>[],get:()=>null}, engine:{run:async()=>({})}, settleMs:0, testMode:true })
    const r = await h({ op:'site-guide', name:'pipe' })
    console.log(JSON.stringify(r)); process.exit(0)`
  const c = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  c.stdout.on('data', (d) => (out += d))
  const done = await new Promise((res) => {
    const t = setTimeout(() => { c.kill('SIGKILL'); res(false) }, 5000)
    c.on('close', () => { clearTimeout(t); res(true) })
  })
  fs.rmSync(home, { recursive: true, force: true })
  assert.ok(done, 'open 이 FIFO 에서 5초 넘게 멈춤(앱 주 흐름이 동기 open 으로 굳음)')
  assert.match(out, /site_bad/)
})
