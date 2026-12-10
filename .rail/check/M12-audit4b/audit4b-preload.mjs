// M12 감사4b 시험용 미리 불러오기(node --import): "기록만 하는 가짜".
// child_process 6종(+fork)·process.kill·net 의 열기/잇기(createServer·connect·createConnection·Server#listen·Socket#connect)를 기록만 하고 실제로는 하지 않는다.
// 기록은 B_LOG(JSONL)에 {k:'cp',fn,file,args} / {k:'kill',pid,sig} / {k:'net',fn,arg} 로 남는다. 진짜 신호·외부 명령·소켓은 없다.
import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import net from 'node:net'

const log = (o) => { try { fs.appendFileSync(process.env.B_LOG, JSON.stringify(o) + '\n') } catch {} }
process.kill = (pid, sig = 0) => { log({ k: 'kill', pid, sig: String(sig) }); throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' }) }
const rec = (fn, file, args) => log({ k: 'cp', fn, file: String(file), args: (Array.isArray(args) ? args : []).map(String) })
const noop = { pid: 0, on() {}, once() {}, kill() {}, unref() {}, stdout: null, stderr: null, stdin: null }
const asyncFake = (fn) => (file, args, opts, cb) => {
  if (!Array.isArray(args)) { cb = typeof opts === 'function' ? opts : cb; opts = args; args = [] }
  if (typeof opts === 'function') cb = opts
  rec(fn, file, args)
  setImmediate(() => { typeof cb === 'function' && cb(new Error('가짜: 외부 명령 없음'), '', '') })
  return noop
}
cp.execFile = asyncFake('execFile')
cp.exec = (cmd, opts, cb) => { rec('exec', String(cmd).split(/\s+/)[0], String(cmd).split(/\s+/).slice(1)); setImmediate(() => (typeof opts === 'function' ? opts : cb)?.(new Error('가짜'), '', '')); return noop }
cp.execFileSync = (file, args) => { rec('execFileSync', file, args); throw new Error('가짜: 외부 명령 없음') }
cp.execSync = (cmd) => { rec('execSync', String(cmd).split(/\s+/)[0], String(cmd).split(/\s+/).slice(1)); throw new Error('가짜: 외부 명령 없음') }
cp.spawnSync = (file, args) => { rec('spawnSync', file, args); return { status: 1, stdout: '', stderr: '', error: new Error('가짜') } }
cp.spawn = (file, args) => { rec('spawn', file, args); throw new Error('가짜: 자식을 띄우지 않음') }
cp.fork = (file, args) => { rec('fork', file, args); throw new Error('가짜: 자식을 띄우지 않음') }
const netRec = (fn, arg) => log({ k: 'net', fn, arg: typeof arg === 'string' ? arg : typeof arg === 'number' ? arg : undefined })
net.createServer = () => { netRec('createServer'); throw new Error('가짜: 소켓을 열지 않음') }
net.connect = net.createConnection = (arg) => { netRec('connect', arg); throw new Error('가짜: 소켓을 잇지 않음') }
net.Server.prototype.listen = function (arg) { netRec('listen', arg); throw new Error('가짜: 소켓을 열지 않음') }
net.Socket.prototype.connect = function (arg) { netRec('socketConnect', arg); throw new Error('가짜: 소켓을 잇지 않음') }
syncBuiltinESMExports()
