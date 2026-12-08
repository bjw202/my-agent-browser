// M7-12 must 9: `stream disable` 이 실패하면 엔진은 close 를 부르지만 그 결과를 확인하지 않고 "닫았다"는 안내와 원래 성공을 그대로 돌려준다.
// close 자체도 실패·시간 초과면 토큰 없는 화면 송출이 열린 채 남는다. 약속(엔진 규칙·M7-6): 송출이 열려 있는데 닫힘을 확인하지 못했으면
// 성공으로 답하지 않고, "닫았습니다" 안내도 붙이지 않는다.
// 엔진 실행(child_process.execFile)을 로더로 가짜로 바꿔 끼운다(M7-7 m12 와 같은 꼴). 앱·진짜 엔진 없음. 시간에 기대지 않는다(시간 초과는 err.killed 로 흉내).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { register } from 'node:module'
import path from 'node:path'
import test from 'node:test'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'node:child_process' && String(c.parentURL).includes('/src/main/engine.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export const execFile = (...a) => globalThis.__m712Exec(...a)'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
const { Engine } = await import('../../../src/main/engine.mjs?m712-9')

const EP = `ws://127.0.0.1:49231/${'f'.repeat(64)}`
const ok = (data = {}) => JSON.stringify({ success: true, data })

for (const [name, closeFails] of [
  ['close 가 실패 답(success:false)', (cb) => cb(Object.assign(new Error('x'), { code: 1 }), JSON.stringify({ success: false, error: 'close 실패(가짜)' }), '')],
  ['close 가 시간 초과(killed)', (cb) => cb(Object.assign(new Error('timeout'), { killed: true }), '', '')],
]) {
  test(`must 9: stream disable 과 ${name} → 송출 표지가 남았으면 성공도 "닫았습니다" 안내도 나오지 않는다`, async () => {
    const base = fs.mkdtempSync('/tmp/m712-9-')
    const sockDir = path.join(base, 's')
    const log = []
    globalThis.__m712Exec = (file, args, opts, cb) => {
      const session = args[args.indexOf('--session') + 1]
      const cmd = args.slice(args.indexOf('--session') + 2).filter((a) => a !== '--json')
      log.push(cmd.join(' '))
      const dir = opts.env.AGENT_BROWSER_SOCKET_DIR
      if (cmd[0] === 'stream' && cmd[1] === 'disable') return setImmediate(() => cb(Object.assign(new Error('x'), { code: 1 }), JSON.stringify({ success: false, error: 'stream disable 실패(가짜)' }), ''))
      if (cmd[0] === 'close') return setImmediate(() => closeFails(cb)) // 표지 파일을 치우지 않는다 = 송출이 그대로 열려 있음
      fs.writeFileSync(path.join(dir, `${session}.stream`), '9999') // 데몬이 뜨면서 송출 표지를 남김
      setImmediate(() => cb(null, ok({ title: 't' }), ''))
    }
    try {
      const eng = new Engine({ home: path.join(base, 'h'), socketDir: sockDir, runId: 'm712' })
      const r = await eng.run('t1', EP, ['get', 'title'])
      const session = eng.sessionOf('t1')
      assert.ok(log.includes('stream disable') && log.includes('close'), `장면 점검: 끄기와 닫기를 시도해야 시험이 뜻이 있다: ${JSON.stringify(log)}`)
      const stillOpen = fs.existsSync(path.join(sockDir, `${session}.stream`))
      assert.equal(stillOpen, true, '장면 점검: 닫기가 실패했으니 송출 표지가 남아 있어야 한다')
      const text = JSON.stringify(r)
      assert.equal(/닫았습니다/.test(text), false, `닫혔는지 확인도 못 했는데 "닫았습니다" 안내가 나감: ${text.slice(0, 200)}`)
      assert.equal(r.success, false, `송출이 열린 채인데 원래 명령이 성공으로 돌아감: ${text.slice(0, 200)}`)
    } finally {
      fs.rmSync(base, { recursive: true, force: true })
    }
  })
}

test('대조(지금도 맞음): 끄기 실패 뒤 close 가 성공해 표지가 사라지면 안내와 함께 원래 결과가 돌아온다', async () => {
  const base = fs.mkdtempSync('/tmp/m712-9b-')
  const sockDir = path.join(base, 's')
  globalThis.__m712Exec = (file, args, opts, cb) => {
    const session = args[args.indexOf('--session') + 1]
    const cmd = args.slice(args.indexOf('--session') + 2).filter((a) => a !== '--json')
    const dir = opts.env.AGENT_BROWSER_SOCKET_DIR
    if (cmd[0] === 'stream') return setImmediate(() => cb(Object.assign(new Error('x'), { code: 1 }), JSON.stringify({ success: false, error: '실패' }), ''))
    if (cmd[0] === 'close') { fs.rmSync(path.join(dir, `${session}.stream`), { force: true }); return setImmediate(() => cb(null, ok(), '')) }
    fs.writeFileSync(path.join(dir, `${session}.stream`), '9999')
    setImmediate(() => cb(null, ok({ title: 't' }), ''))
  }
  try {
    const eng = new Engine({ home: path.join(base, 'h'), socketDir: sockDir, runId: 'm712' })
    const r = await eng.run('t1', EP, ['get', 'title'])
    assert.equal(fs.existsSync(path.join(sockDir, `${eng.sessionOf('t1')}.stream`)), false)
    assert.equal(r.success, true)
    assert.ok(/닫았습니다/.test(JSON.stringify(r)))
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})
