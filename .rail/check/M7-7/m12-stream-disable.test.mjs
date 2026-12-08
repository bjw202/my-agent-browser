// M7-7 must 12: 엔진 데몬이 뜰 때마다 토큰 없는 화면 송출 포트를 연다. 앱은 명령 뒤 `stream disable` 로 끄는데, 이 끄기가 실패해도(오류·시간 초과) 원래 명령은 성공으로 돌아간다.
// 엔진 실행(child_process.execFile)을 가짜로 바꿔 끼운다(로더 훅, 앱·진짜 엔진 없음). 가짜 엔진: 첫 명령이 송출 표지 파일(<세션>.stream)을 만들고, `stream disable` 은 실패로 답한다.
// 약속(엔진 규칙·M7-6): 송출이 열려 있는데 끄지 못했으면 — 성공으로 답하지 않거나, 그 세션 데몬을 내려(close) 송출이 닫히게 한다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { register } from 'node:module'
import path from 'node:path'
import test from 'node:test'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'node:child_process' && String(c.parentURL).includes('/src/main/engine.mjs')) return { url: 'data:text/javascript,' + encodeURIComponent('export const execFile = (...a) => globalThis.__m77Exec(...a)'), shortCircuit: true }
  return next(s, c)
}`),
  import.meta.url,
)
const { Engine } = await import('../../../src/main/engine.mjs?m12')

const EP = `ws://127.0.0.1:49231/${'d'.repeat(64)}`
const ok = (data = {}) => JSON.stringify({ success: true, data })

test('must 12: stream disable 이 실패했는데 원래 명령이 성공으로 돌아오고 데몬도 안 내려간다', async () => {
  const base = fs.mkdtempSync('/tmp/m77e-')
  const sockDir = path.join(base, 's')
  const log = []
  globalThis.__m77Exec = (file, args, opts, cb) => {
    const session = args[args.indexOf('--session') + 1]
    const cmd = args.slice(args.indexOf('--session') + 2).filter((a) => a !== '--json')
    log.push({ session, cmd: cmd.join(' ') })
    const dir = opts.env.AGENT_BROWSER_SOCKET_DIR
    if (cmd[0] === 'stream' && cmd[1] === 'disable') return setImmediate(() => cb(Object.assign(new Error('x'), { code: 1 }), JSON.stringify({ success: false, error: 'stream disable 실패(가짜)' }), ''))
    if (cmd[0] === 'close') {
      fs.rmSync(path.join(dir, `${session}.stream`), { force: true })
      return setImmediate(() => cb(null, ok(), ''))
    }
    fs.writeFileSync(path.join(dir, `${session}.stream`), '9999') // 데몬이 뜨면서 송출 표지를 남김
    setImmediate(() => cb(null, ok({ title: 't' }), ''))
  }
  try {
    const eng = new Engine({ home: path.join(base, 'h'), socketDir: sockDir, runId: 'm77' })
    const r = await eng.run('t1', EP, ['get', 'title'])
    const session = eng.sessionOf('t1')
    const tried = log.some((l) => l.cmd === 'stream disable')
    const closed = log.some((l) => l.cmd === 'close' && l.session === session)
    assert.ok(tried, '가짜 엔진 점검: stream disable 을 시도해야 시험이 뜻이 있다')
    const stillOpen = fs.existsSync(path.join(sockDir, `${session}.stream`))
    assert.ok(r.success === false || closed || !stillOpen, `송출이 열려 있는데(표지 남음=${stillOpen}) 성공으로 돌아왔고 데몬도 안 내려감: ${JSON.stringify(log.map((l) => l.cmd))}`)
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})
