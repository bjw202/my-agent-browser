// M12 감사3b 시험용 미리 불러오기(node --import): child_process 의 execFile·execFileSync·spawn·spawnSync·exec·execSync 와 process.kill 을 "기록만 하는 가짜"로 바꾼다.
// 기록은 B_LOG(JSONL)에 {k:'cp',fn,file,args} / {k:'kill',pid,sig} 로 남는다. 진짜 신호도 진짜 외부 명령도 없다(모든 kill 은 ESRCH, 엔진 `session list` 에만 세션 0개로 답함).
import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'

const log = (o) => { try { fs.appendFileSync(process.env.B_LOG, JSON.stringify(o) + '\n') } catch {} }
process.kill = (pid, sig = 0) => { log({ k: 'kill', pid, sig: String(sig) }); throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' }) }
const sessionList = (args) => { const a = (args ?? []).map(String); return a.includes('session') && a.includes('list') ? '{"success":true,"data":{"sessions":[]}}' : null }
const rec = (fn, file, args) => log({ k: 'cp', fn, file: String(file), args: (args ?? []).map(String) })
const asyncFake = (fn) => (file, args, opts, cb) => {
  if (!Array.isArray(args)) { cb = typeof opts === 'function' ? opts : cb; opts = args; args = [] }
  if (typeof opts === 'function') cb = opts
  rec(fn, file, args)
  setImmediate(() => { const v = sessionList(args); typeof cb === 'function' && (v ? cb(null, v, '') : cb(new Error('가짜: 외부 명령 없음'), '', '')) })
  return { pid: 0, on() {}, kill() {} }
}
cp.execFile = asyncFake('execFile')
cp.exec = (cmd, opts, cb) => { rec('exec', String(cmd).split(/\s+/)[0], String(cmd).split(/\s+/).slice(1)); (typeof opts === 'function' ? opts : cb)?.(new Error('가짜'), '', ''); return { pid: 0, on() {}, kill() {} } }
cp.execFileSync = (file, args) => { rec('execFileSync', file, args); const v = sessionList(args); if (v === null) throw new Error('가짜: 외부 명령 없음'); return v }
cp.execSync = (cmd) => { rec('execSync', String(cmd).split(/\s+/)[0], String(cmd).split(/\s+/).slice(1)); throw new Error('가짜: 외부 명령 없음') }
cp.spawnSync = (file, args) => { rec('spawnSync', file, args); return { status: 1, stdout: '', stderr: '', error: new Error('가짜') } }
cp.spawn = (file, args) => { rec('spawn', file, args); throw new Error('가짜: 자식을 띄우지 않음') }
syncBuiltinESMExports()
