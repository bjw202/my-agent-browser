// M12-8 b 시험용 미리 불러오기(node --import): 이 프로세스의 process.kill 과 child_process.execFile 을 가짜로 바꿔 끼운다.
// 가짜 pid(B_FAKE.pids)에는 실제 신호가 가지 않고 B_SIGLOG 에 한 줄씩 적힌다. 가짜가 아닌 pid 로 가는 신호는 보내지 않고 거절(ESRCH)하며 'REAL' 로 적는다.
import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'

const cfg = JSON.parse(process.env.B_FAKE ?? '{}') // { pids:[..], liveMs, lstart:{ "<pid>": "<글>" } }
const fake = new Set(cfg.pids ?? [])
const dead = new Set()
const t0 = Date.now()
const log = (o) => { try { fs.appendFileSync(process.env.B_SIGLOG, JSON.stringify(o) + '\n') } catch {} }
const esrch = () => Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })
process.kill = (pid, sig = 0) => {
  if (!fake.has(pid)) { log({ pid, sig: String(sig), real: true }); throw esrch() }
  if (sig === 0 || sig === '0') { if (dead.has(pid) || Date.now() - t0 > (cfg.liveMs ?? 1500)) throw esrch(); return true }
  log({ pid, sig: String(sig) })
  dead.add(pid)
  return true
}
cp.execFile = (file, args, opts, cb) => {
  if (typeof opts === 'function') cb = opts
  setImmediate(() => {
    if (file === 'ps' && args?.includes('lstart=')) {
      const v = cfg.lstart?.[args[1]]
      return v ? cb(null, v + '\n', '') : cb(new Error('ps 실패(가짜)'), '', '')
    }
    cb(new Error('가짜: 외부 명령 없음'), '', '')
  })
  return { pid: 0 }
}
syncBuiltinESMExports()
