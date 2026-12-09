// M12-5 확인: sites/<이름>.md 가 FIFO(특수 파일)이면 앱 처리기가 open 에서 멈추지 않아야 한다.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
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

// 같은 호출을 임시 앱 자리에서 돌리는 도우미(앱을 띄우지 않고 처리기만 부른다)
const callGuide = (home, name) => {
  const script = `
    process.env.MAB_HOME=${JSON.stringify(home)}
    const { createHandler } = await import(${JSON.stringify(path.join(root, 'src/main/commands.mjs'))})
    const h = createHandler({ tabs:{list:()=>[],get:()=>null}, engine:{run:async()=>({})}, settleMs:0, testMode:true })
    console.log(JSON.stringify(await h({ op:'site-guide', name:${JSON.stringify(name)} }))); process.exit(0)`
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { timeout: 10000 }).toString())
}
const tmpHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'm125f-'))

test('하드 링크(nlink>1) 안내는 거절된다', () => {
  const home = tmpHome(); const sites = path.join(home, 'sites')
  fs.mkdirSync(sites, { mode: 0o700 })
  fs.writeFileSync(path.join(home, 'orig.txt'), 'SECRET-BODY', { mode: 0o600 })
  fs.linkSync(path.join(home, 'orig.txt'), path.join(sites, 'hard.md'))
  const r = callGuide(home, 'hard')
  fs.rmSync(home, { recursive: true, force: true })
  assert.equal(r.ok, false); assert.equal(r.code, 'site_bad')
  assert.ok(!JSON.stringify(r).includes('SECRET-BODY'))
})

test('읽기 요청은 sites 폴더를 만들지 않는다', () => {
  const home = tmpHome()
  const r = callGuide(home, 'none')
  const made = fs.existsSync(path.join(home, 'sites'))
  fs.rmSync(home, { recursive: true, force: true })
  assert.equal(r.code, 'site_not_found')
  assert.ok(r.error.includes('만들'), r.error)
  assert.equal(made, false)
})

test('빈 안내 파일은 빈 안내 한 줄', () => {
  const home = tmpHome(); const sites = path.join(home, 'sites')
  fs.mkdirSync(sites, { mode: 0o700 }); fs.writeFileSync(path.join(sites, 'empty.md'), '', { mode: 0o600 })
  const r = callGuide(home, 'empty')
  fs.rmSync(home, { recursive: true, force: true })
  assert.equal(r.ok, true)
  assert.ok(r.data.text.includes('빈 안내') && !r.data.text.includes('\n'), r.data.text)
})
