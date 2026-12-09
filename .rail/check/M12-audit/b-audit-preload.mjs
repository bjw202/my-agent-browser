// M12 감사 b 시험용 미리 불러오기(node --import): process.kill·child_process.execFile/execFileSync 를 가짜로 바꾼다.
// B_FAKE = { pids:[..], liveMs, lstart:{pid:글}, cmd:{pid:명령 줄 글(환경 변수 글 포함)} }. 가짜 pid 의 ps(lstart=, command=, args=, eww 어느 꼴이든)에 답하고,
// 신호는 B_SIGLOG 에 적을 뿐 보내지 않는다. 가짜가 아닌 pid 로 가는 신호는 거절(ESRCH)하고 real:true 로 적는다.
import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'

const cfg = JSON.parse(process.env.B_FAKE ?? '{}')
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
const psAnswer = (file, args) => {
  if (file !== 'ps') return null
  const pid = (args ?? []).map(String).find((a) => fake.has(Number(a)))
  if (pid === undefined) return null
  const a = args.map(String).join(' ')
  if (a.includes('lstart=')) return cfg.lstart?.[pid] ? cfg.lstart[pid] + '\n' : null
  if (a.includes('command=') || a.includes('args=')) return cfg.cmd?.[pid] ? cfg.cmd[pid] + '\n' : null
  return null
}
cp.execFile = (file, args, opts, cb) => {
  if (typeof opts === 'function') cb = opts
  setImmediate(() => { const v = psAnswer(file, args); v ? cb(null, v, '') : cb(new Error('가짜: 외부 명령 없음'), '', '') })
  return { pid: 0 }
}
cp.execFileSync = (file, args) => { const v = psAnswer(file, args); if (v === null) throw new Error('가짜: 외부 명령 없음'); return v }
syncBuiltinESMExports()
