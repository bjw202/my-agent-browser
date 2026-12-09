// mab js 상주 실행(M12-4, G39): 이름 붙인 Node 프로세스 하나가 호출 사이 변수를 들고 산다.
// D-05: 앱 안이 아니라 명령줄 쪽 프로세스다. 걸음마다 지금 mab js 와 같은 앱 소켓 요청을 보내므로 분류표·응답 관문·rawRun 한 자리를 그대로 받는다.
// 명령줄과는 앱 자리 아래 res/ 폴더(0700)의 0600 소켓으로만 말한다. 다리 주소·토큰은 이 프로세스의 환경·인자·답에 없다(띄울 때 환경에서 뺀다).
// 운영체제를 모르는 층이다: 소켓·path·프로세스 신호만 쓴다.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { WAIT_HUMAN_DEFAULT_MS, errorTail } from '../main/commands.mjs'
import { mabHome, socketPath } from '../main/paths.mjs'
import { send } from './mab.mjs'
import { makeApi } from './script.mjs'

const WAIT_HUMAN_MAX_MS = 600_000
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/
export const IDLE_MS = 30 * 60_000
const envInt = (k, d) => (Number(process.env[k]) > 0 ? Number(process.env[k]) : d)
export const residentDir = (env = process.env) => path.join(mabHome(env), 'res')
const sockOf = (name) => path.join(residentDir(), `${name}.sock`)
const metaOf = (name) => path.join(residentDir(), `${name}.json`)
export const validName = (n) => typeof n === 'string' && NAME_RE.test(n)
const alive = (pid) => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
// 메타 파일의 pid 가 정말 이 이름의 상주 실행인지(명령 줄에 resident.mjs 와 --serve 이름) 본다. 아니면 신호를 보내지 않는다.
export const isResidentPid = (pid, name) => {
  if (!Number.isInteger(pid) || pid <= 1) return false
  try {
    const cmd = execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return cmd.includes('resident.mjs') && `${cmd.trim()} `.includes(`--serve ${name} `)
  } catch { return false }
}
// 그 pid 프로세스의 시작 시각 글(ps lstart). 못 읽으면 null
export const lstartOfPid = (pid) => {
  try { return execFileSync('ps', ['-p', String(pid), '-o', 'lstart='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null } catch { return null }
}
// 신호를 보내기 바로 앞 확인: 명령 줄이 이 이름의 상주 실행이고 시작 시각이 메타에 적어 둔 것과 같을 때만 true(모르면 false)
// 그 프로세스 환경의 앱 자리(MAB_HOME)가 home 인가(ps eww 의 명령 줄 끝 환경 글). 모르면 false
const homeOfPidIs = (pid, home) => {
  if (typeof home !== 'string' || !home) return false
  try {
    const cmd = execFileSync('ps', ['eww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return `${cmd.trim()} `.includes(` MAB_HOME=${home} `)
  } catch { return false }
}
const sameResident = (pid, name, lstart, home) => isResidentPid(pid, name) && !!lstart && lstartOfPid(pid) === lstart && home === mabHome() && homeOfPidIs(pid, home)
// 앱 소켓 파일의 정체(inode·만든 시각): 앱이 다시 뜨면 달라진다. 못 읽으면 null
const appSockId = () => { try { const st = fs.statSync(socketPath()); return `${st.ino}:${Math.round(st.birthtimeMs)}` } catch { return null } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const oneLine = (s) => String(s ?? '').replace(/\s*[\r\n]+\s*/g, ' ').slice(0, 300)
const failLine = (e) => `mab js: ${oneLine(String(e?.message ?? e).split('\n')[0])} ${errorTail({ code: e?.code ?? 'script_error', url: e?.url, committed: e?.committed, stopped: e?.stopped, dialog: e?.dialog, reason: e?.reason, late: e?.late })}`

// ── 한 줄 JSON 말하기(명령줄 ↔ 상주 실행) ──
function ask(sock, msg, timeoutMs) {
  return new Promise((resolve) => {
    const c = net.createConnection(sock)
    let buf = ''
    const timer = setTimeout(() => { c.destroy(); resolve({ ok: false, code: 'resident_timeout', error: '상주 실행이 제때 답하지 않았습니다' }) }, timeoutMs)
    c.setEncoding('utf8')
    c.on('connect', () => c.write(JSON.stringify(msg) + '\n'))
    c.on('data', (d) => (buf += d))
    c.on('end', () => { clearTimeout(timer); try { resolve(JSON.parse(buf)) } catch { resolve({ ok: false, code: 'bad_reply', error: '상주 실행의 답을 읽지 못했습니다' }) } })
    c.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, gone: ['ENOENT', 'ECONNREFUSED'].includes(e.code), code: 'resident_gone', error: e.message }) })
  })
}

// ── 상주 실행 프로세스 쪽 ──
// 꼭대기 선언을 문맥 전역(globalThis)에 대입하는 꼴로 바꿔, 호출마다 같은 규칙으로 변수가 이어지게 한다(await 유무·선언 꼴과 무관).
//  var/let/const 이름 = … → globalThis.이름 = … (여러 선언자·구조 분해·값 없는 let 포함, 같은 이름 다시 선언해도 새 값)
//  class 이름 → globalThis.이름 = class 이름 · function 이름 은 그대로 두고 이름을 funcs 로 돌려준다(호출 맨 앞에서 전역에 올림)
const IDENT = /^[A-Za-z_$][\w$]*/
function matchClose(code, j) {
  let d = 0
  for (let i = j; i < code.length; i++) {
    const ch = code[i]
    if (ch === '"' || ch === "'" || ch === '`') { i++; while (i < code.length && code[i] !== ch) i += code[i] === '\\' ? 2 : 1; continue }
    if ('([{'.includes(ch)) d++
    else if (')]}'.includes(ch)) { d--; if (d === 0) return i }
  }
  return -1
}
// 괄호 칸 종류: 'p' 소괄호·대괄호, 'H' 머리 소괄호(if·for·while·switch·catch·with), 'b' 문장 블록, 'f' 함수 몸통, 'o' 객체·클래스 몸통
const HEAD_KW = new Set(['if', 'for', 'while', 'switch', 'catch', 'with'])
const wordBefore = (code, i) => {
  let j = i - 1
  while (j >= 0 && /\s/.test(code[j])) j--
  let k = j
  while (k >= 0 && /[\w$]/.test(code[k])) k--
  return { word: code.slice(k + 1, j + 1), start: k + 1 }
}
const isHeadParen = (code, i) => {
  let w = wordBefore(code, i)
  if (w.word === 'await') w = wordBefore(code, w.start)
  return HEAD_KW.has(w.word)
}
export function transformTopLevel(code) {
  let out = ''
  let stmtStart = true
  let inDecl = false
  let closeParen = false
  let declEnd = -1
  let declLevel = 0
  let lastClose = false // 방금 닫힌 소괄호가 머리(if 등)였는가
  const stack = []
  const atStmt = () => stack.length === 0 || stack[stack.length - 1] === 'b' || stack[stack.length - 1] === 'f'
  const noFn = () => !stack.includes('f') // 함수 안이 아니면 var 는 함수 범위 = 이 호출의 전역
  const funcs = []
  const endDecl = () => { if (closeParen) { out += ')'; closeParen = false } inDecl = false; declEnd = out.length }
  const braceKind = (i) => {
    if (stmtStart) return 'b'
    let j = i - 1
    while (j >= 0 && /\s/.test(code[j])) j--
    if (j < 0) return 'b'
    const c = code[j]
    if (c === ')') return lastClose ? 'b' : 'f'
    if (c === '>' && code[j - 1] === '=') return 'f'
    if (/[\w$]/.test(c)) { const w = wordBefore(code, j + 1).word; return ['else', 'do', 'try', 'finally'].includes(w) ? 'b' : 'o' }
    return 'o'
  }
  // 선언자 하나를 읽어 바꿔 쓰고 다음 위치를 돌려준다(못 알아보면 null)
  const declarator = (i, emit = true) => {
    let j = i
    while (j < code.length && /\s/.test(code[j])) j++
    const m = /^([A-Za-z_$][\w$]*)\s*(=(?!=))?/.exec(code.slice(j, j + 200))
    if (m) {
      if (!emit) return j
      if (m[2]) { out += `globalThis.${m[1]} =`; return j + m[0].length }
      out += `globalThis.${m[1]} = undefined`; return j + m[1].length
    }
    if (code[j] === '{' || code[j] === '[') {
      const e = matchClose(code, j)
      const mm = e > 0 ? /^\s*=(?!=)/.exec(code.slice(e + 1, e + 50)) : null
      if (!mm) return null
      if (!emit) return j
      out += `;(${code.slice(j, e + 1)} =`; closeParen = true
      return e + 1 + mm[0].length
    }
    return null
  }
  for (let i = 0; i < code.length; ) {
    const ch = code[i]
    if (ch === '/' && code[i + 1] === '/') { const j = code.indexOf('\n', i); const e = j < 0 ? code.length : j; out += code.slice(i, e); i = e; continue }
    if (ch === '/' && code[i + 1] === '*') { const j = code.indexOf('*/', i + 2); const e = j < 0 ? code.length : j + 2; out += code.slice(i, e); i = e; continue }
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1
      while (j < code.length && code[j] !== ch) j += code[j] === '\\' ? 2 : 1
      out += code.slice(i, j + 1); i = j + 1; stmtStart = false; continue
    }
    if (stmtStart && !inDecl && atStmt()) {
      const rest = code.slice(i, i + 300)
      // for (var …) 머리의 var: var 를 떼고 이름을 전역에 미리 만든다(sloppy 대입이 전역으로 간다). 함수 안은 건드리지 않는다.
      const fh = noFn() ? /^for\s*(?:await\s*)?\(\s*var\s+/.exec(rest) : null
      if (fh) {
        const open = i + rest.indexOf('(')
        const close = matchClose(code, open)
        if (close > 0) {
          const head = code.slice(i + fh[0].length, close)
          const names = []
          let d = 0
          const grab = (from) => { const m = IDENT.exec(head.slice(from).replace(/^\s+/, '')); if (m) names.push(m[0]) }
          grab(0)
          for (let k = 0; k < head.length; k++) {
            const c2 = head[k]
            if (c2 === '"' || c2 === "'" || c2 === '`') { k++; while (k < head.length && head[k] !== c2) k += head[k] === '\\' ? 2 : 1; continue } // 문자열 안 쉼표·괄호는 이름 구분이 아니다
            if ('([{'.includes(c2)) d++
            else if (')]}'.includes(c2)) d--
            else if (d === 0 && (c2 === ';' || (/\s/.test(c2) && /^\s+(?:of|in)\s/.test(head.slice(k))))) break
            else if (d === 0 && c2 === ',') grab(k + 1)
          }
          out += names.map((n) => `if(!('${n}' in globalThis))globalThis.${n}=undefined;`).join('') + code.slice(i, open + 1)
          i += fh[0].length
          stmtStart = false; stack.push('H') // 머리 괄호 안으로 들어간 셈
          continue
        }
      }
      // 레이블: `이름: { … }` 의 블록 앞 이름은 그대로 두고 블록은 문장 블록으로 읽는다
      const lb = /^([A-Za-z_$][\w$]*)\s*:(?!:)\s*(?=\{)/.exec(rest)
      if (lb && !/^(?:default|case)$/.test(lb[1])) { out += lb[0]; i += lb[0].length; stmtStart = true; continue }
      // var 는 함수 안이 아니면 블록(if·for·레이블 …) 안에서도 이 호출 전역으로, let·const 는 꼭대기에서만(블록 안은 블록 범위 그대로)
      const k = /^(?:var|let|const)(?=[\s{[])/.exec(rest)
      if (k && (k[0] === 'var' ? noFn() : stack.length === 0) && declarator(i + k[0].length, false) !== null) {
        const n = declarator(i + k[0].length)
        inDecl = true; declLevel = stack.length; stmtStart = false; i = n; continue
      }
      const f = /^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(rest)
      if (f && stack.length === 0) { funcs.push(f[1]); declEnd = -1 }
      const c = stack.length === 0 ? /^class\s+([A-Za-z_$][\w$]*)/.exec(rest) : null
      if (c) { out += `globalThis.${c[1]} = class ${c[1]}`; i += c[0].length; stmtStart = false; continue }
    }
    if (inDecl && stack.length === declLevel) {
      if (ch === ',') {
        if (closeParen) { out += ')'; closeParen = false }
        out += ';'; i++
        const n = declarator(i)
        if (n === null) inDecl = false
        else i = n
        continue
      }
      if (ch === ';' || ch === '}') endDecl()
      else if (ch === '\n') {
        const last = out.trimEnd().slice(-1)
        const next = (/^\s*(\S)/.exec(code.slice(i)) ?? [])[1] ?? ''
        if (!(',=+-*/%&|?:<>.^~!'.includes(last) || '.,?+*/|&:=<>%^'.includes(next))) endDecl()
        else { out += ch; i++; continue }
      }
    }
    if (ch === '(') { stack.push(isHeadParen(code, i) ? 'H' : 'p'); stmtStart = false }
    else if (ch === '[') { stack.push('p'); stmtStart = false }
    else if (ch === '{') { const kd = braceKind(i); stack.push(kd); stmtStart = kd === 'b' || kd === 'f' }
    else if (ch === ')' || ch === ']') { const t = stack.pop(); if (ch === ')') lastClose = t === 'H'; stmtStart = false }
    else if (ch === '}') { stack.pop(); stmtStart = atStmt() }
    else if (ch === ';' || ch === '\n') stmtStart = atStmt()
    else if (!/\s/.test(ch)) stmtStart = false
    out += ch; i++
  }
  if (inDecl) endDecl()
  const endsWithDecl = declEnd >= 0 && out.slice(declEnd).replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').replace(/[\s;]/g, '') === ''
  return { out, funcs, endsWithDecl }
}
export const hoistTopLevel = (code) => transformTopLevel(code).out

const show = (value) => (value === undefined ? null : (typeof value === 'string' ? value : JSON.stringify(value)) + '\n')

async function serve(name, space) {
  for (const k of Object.keys(process.env)) if (/^AGENT_BROWSER|CDP/i.test(k)) delete process.env[k]
  const dir = residentDir()
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.chmodSync(dir, 0o700)
  const sock = sockOf(name)
  const appId = appSockId() // 시작할 때의 앱 소켓 정체: 앱이 다시 뜨면(다른 실행) 끝낸다
  const appChanged = () => { const now = appSockId(); return appId !== null && now !== null && now !== appId }
  let swapped = false
  const swappedError = () => Object.assign(new Error('앱이 다시 떠서 이 상주 실행을 끝냅니다. 다시 시작하세요'), { code: 'app_down' })
  const stepSend = (req) => {
    // 받은 호출을 도는 도중에도 걸음을 보내기 바로 앞에서 앱 정체를 다시 본다: 바뀌었으면 보내지 않는다
    if (swapped || appChanged()) { swapped = true; return Promise.reject(swappedError()) }
    const r = { ...req, bind: space }
    if (r.op === 'tab-create' && !r.space) r.space = space
    return send(r, r.op === 'wait-human' ? { timeoutMs: Math.min(r.timeoutMs ?? WAIT_HUMAN_DEFAULT_MS, WAIT_HUMAN_MAX_MS) + 30_000 } : undefined)
  }
  process.stdout.on('error', () => {})
  const fail = (code, error) => { process.stdout.write(JSON.stringify({ ok: false, code, error }) + '\n'); process.exit(1) }
  // 묶기 시작 검사: 작업 공간이 있고, 그 안에 로그인한 탭(엄격)이 없어야 한다(판정은 앱의 탭 목록 답에서)
  const sl = await stepSend({ op: 'space-list' })
  if (sl.down) fail('app_down', '앱이 꺼져 있습니다')
  if (!sl.ok || !(sl.data?.spaces ?? []).some((s) => s.id === space)) fail('usage', `작업 공간 ${oneLine(space).slice(0, 20)} 가 없습니다 (mab space list)`)
  const tl = await send({ op: 'tab-list' })
  if (!tl.ok) fail(tl.code ?? 'engine_error', oneLine(tl.error))
  if ((tl.data?.tabs ?? []).some((t) => t.space === space && t.strict)) fail('strict_tab', `작업 공간 ${space} 에 로그인한 탭이 있어 상주 실행을 묶지 못합니다. 로그인한 탭은 한 줄 명령(mab --tab …)으로 하세요`)

  const api = makeApi({ send: stepSend })
  const ctx = vm.createContext({ ...api, console: { log() {}, error() {} }, setTimeout, clearTimeout })
  const importer = vm.constants?.USE_MAIN_CONTEXT_DEFAULT_LOADER
  const opts = importer ? { importModuleDynamically: importer } : {}
  let busy = Promise.resolve()
  let idle
  const idleMs = envInt('MAB_RESIDENT_IDLE_MS', IDLE_MS)
  const bye = (code = 0) => { try { fs.unlinkSync(sock) } catch {} try { fs.unlinkSync(metaOf(name)) } catch {} process.exit(code) }
  const arm = () => { clearTimeout(idle); idle = setTimeout(() => bye(0), idleMs); idle.unref?.() }

  const runOne = async (code, timeoutMs) => {
    const limited = (p) => (timeoutMs ? Promise.race([p, new Promise((_, rej) => { const t = setTimeout(() => { const e = new Error(`${timeoutMs}ms 한도를 넘겨 상주 실행을 멈춥니다 (이미 연 탭은 그대로 있습니다: mab tab list)`); e.code = 'script_timeout'; e.fatal = true; rej(e) }, timeoutMs); t.unref?.() })]) : p)
    const { out: body, funcs, endsWithDecl } = transformTopLevel(code)
    const src = funcs.map((n) => `globalThis.${n} = ${n};`).join('') + body
    let script = null
    try { script = new vm.Script(src, opts) } catch {}
    let value
    if (script) {
      try { value = script.runInContext(ctx, timeoutMs ? { timeout: timeoutMs } : undefined) } catch (e) { if (e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') { const t = new Error(`${timeoutMs}ms 한도를 넘겨 이 호출을 멈췄습니다 (이미 연 탭은 그대로 있습니다: mab tab list)`); t.code = 'script_timeout'; throw t } throw e }
    } else {
      // await 가 든 한 식이면 그 값을 돌려주고(return (식)), 여러 문장이면 return 으로 값을 낸다
      let fn
      try { fn = new vm.Script(`(async () => (\n${src.trim().replace(/;+\s*$/, '')}\n))`, opts).runInContext(ctx) } catch { fn = new vm.Script(`(async () => {\n${src}\n})`, opts).runInContext(ctx) }
      value = fn()
    }
    const v = await limited(Promise.resolve(value))
    return show(endsWithDecl ? undefined : v)
  }

  const server = net.createServer((c) => {
    let buf = ''
    c.setEncoding('utf8')
    c.on('error', () => {})
    c.on('data', (d) => {
      buf += d
      const nl = buf.indexOf('\n')
      if (nl < 0) return
      let req
      try { req = JSON.parse(buf.slice(0, nl)) } catch { return void c.end(JSON.stringify({ ok: false, code: 'usage', error: '요청을 읽지 못했습니다' }) + '\n') }
      buf = ''
      if (req.stop) return void c.end(JSON.stringify({ ok: true }) + '\n', () => bye(0))
      if (appChanged()) return void c.end(JSON.stringify({ ok: false, line: 'mab js: 앱이 다시 떠서 이 상주 실행을 끝냅니다. 다시 시작하세요 [app_down]', exit: 3 }) + '\n', () => bye(1))
      // 같은 이름의 호출은 차례로(한 번에 하나)
      busy = busy.then(async () => {
        clearTimeout(idle)
        let reply
        let die = false
        try {
          const out = await runOne(String(req.code ?? ''), Number(req.timeoutMs) > 0 ? Number(req.timeoutMs) : 0)
          if (swapped || appChanged()) { swapped = true; throw swappedError() } // 도는 사이 앱이 바뀌었으면 옛 변수로 만든 답도 돌려주지 않는다
          reply = { ok: true, out }
        } catch (e) {
          if (e?.code === 'app_down') die = true
          if (e?.fatal) die = true // 한도를 넘긴 비동기 호출은 남은 걸음이 계속 나가지 않게 이 상주 실행을 끈다
          reply = { ok: false, line: failLine(e), receipt: e?.receipt ?? null, exit: e?.code === 'app_down' ? 3 : e?.code === 'need_tab' || e?.code === 'usage' ? 2 : 1 }
        }
        if (!c.destroyed) c.end(JSON.stringify(reply) + '\n', () => die && bye(1))
        else if (die) bye(1)
        arm()
      })
    })
  })
  try { fs.unlinkSync(sock) } catch {}
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(sock, resolve) }).catch((e) => fail('resident_start', oneLine(e.message)))
  fs.chmodSync(sock, 0o600)
  fs.writeFileSync(metaOf(name), JSON.stringify({ name, space, pid: process.pid, at: Date.now(), lstart: lstartOfPid(process.pid), home: mabHome() }), { mode: 0o600 })
  // 앱 소켓이 사라지면 스스로 끝낸다(연결이 안 되는 것이 두 번 이어질 때)
  let misses = 0
  const poll = setInterval(async () => {
    const r = await new Promise((res) => { const c = net.createConnection(socketPath()); c.on('connect', () => { c.destroy(); res(true) }); c.on('error', () => res(false)) })
    misses = r ? 0 : misses + 1
    if (misses >= 2 || appChanged()) bye(0)
  }, envInt('MAB_RESIDENT_POLL_MS', 2000))
  poll.unref?.()
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => bye(0))
  arm()
  process.stdout.write(JSON.stringify({ ok: true, pid: process.pid }) + '\n')
}

// ── 명령줄 쪽 ──
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^AGENT_BROWSER|CDP/i.test(k)))

async function start(name, space) {
  // 앱 자리를 환경에 분명히 적어 둔다(stop 이 신호 앞에서 ps 환경과 대조한다)
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--serve', name, space], { detached: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...cleanEnv(), MAB_HOME: mabHome() } })
  const line = await new Promise((resolve) => {
    let buf = ''
    const timer = setTimeout(() => resolve(null), 15_000)
    child.stdout.on('data', (d) => { buf += d; const nl = buf.indexOf('\n'); if (nl >= 0) { clearTimeout(timer); resolve(buf.slice(0, nl)) } })
    child.on('exit', () => { clearTimeout(timer); resolve(buf.split('\n')[0] || null) })
  })
  child.stdout.destroy()
  child.unref()
  let r = null
  try { r = JSON.parse(line) } catch {}
  if (!r?.ok) { try { if (child.exitCode === null) process.kill(child.pid) } catch {} }
  return r ?? { ok: false, code: 'resident_start', error: '상주 실행이 뜨지 않았습니다' }
}

export async function listResidents() {
  const dir = residentDir()
  let names = []
  try { names = fs.readdirSync(dir).filter((f) => f.endsWith('.json')) } catch {}
  const rows = []
  for (const f of names) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
      if (validName(m.name) && alive(m.pid) && isResidentPid(m.pid, m.name)) rows.push({ name: m.name, space: m.space, pid: m.pid })
      else { try { fs.unlinkSync(path.join(dir, f)) } catch {} try { fs.unlinkSync(sockOf(f.slice(0, -5))) } catch {} }
    } catch {}
  }
  return rows
}

// 명령줄에서 부른다: p = { keep | stop | list, space, timeoutMs, code }. 종료 코드를 돌려준다.
export async function runResident(p, { out, err }) {
  if (p.list) {
    const rows = await listResidents()
    out.write(JSON.stringify({ residents: rows }) + '\n')
    return 0
  }
  const name = p.keep ?? p.stop
  if (!validName(name)) return err.write('mab js: 이름은 영문자·숫자·-·_ 24자 안으로 적으세요. 쓰는 법: mab js --keep <이름> [--space <s>] -e \'<코드>\' | --stop <이름> | --list [usage]\n'), 2
  const sock = sockOf(name)
  if (p.stop) {
    let pid = null
    let lstart = null
    let hadMeta = false
    let metaHome = null
    try { const m = JSON.parse(fs.readFileSync(metaOf(name), 'utf8')); pid = m.pid; lstart = m.lstart ?? null; metaHome = m.home ?? null; hadMeta = true } catch {}
    if (pid !== null && !isResidentPid(pid, name)) pid = null // 남의 프로세스일 수 있으니 신호를 보내지 않고 메타만 지운다
    const r = await ask(sock, { stop: true }, 5000)
    if (r.gone && !hadMeta) return err.write(`mab js: 상주 실행 ${name} 이 없습니다 (mab js --list) [usage]\n`), 2
    if (pid) {
      for (let i = 0; i < 40 && alive(pid); i++) await sleep(50)
      if (alive(pid) && sameResident(pid, name, lstart, metaHome)) { try { process.kill(pid, 'SIGKILL') } catch {} } // 신호 바로 앞에서 다시 확인: 내가 띄운 pid 만(모르면 안 보냄)
    }
    try { fs.unlinkSync(sock) } catch {}
    try { fs.unlinkSync(metaOf(name)) } catch {}
    out.write(JSON.stringify({ stopped: name }) + '\n')
    return 0
  }
  const callMs = (p.timeoutMs ?? 0) > 0 ? p.timeoutMs + 10_000 : 600_000
  const call = () => ask(sock, { code: p.code, timeoutMs: p.timeoutMs }, callMs)
  let r = await call()
  // 같은 이름의 첫 호출이 동시에 와도 띄우는 쪽은 하나: 잠금 파일(0600, 배타 생성)을 얻은 쪽만 띄우고, 진 쪽은 소켓이 열리길 기다려 붙는다
  const lockPath = path.join(residentDir(), `${name}.lock`)
  let lock = null
  for (let i = 0; r.gone && lock === null && i < 600; i++) {
    fs.mkdirSync(residentDir(), { recursive: true, mode: 0o700 })
    try { lock = fs.openSync(lockPath, 'wx', 0o600) } catch (e) {
      if (e.code !== 'EEXIST') return err.write(`mab js: ${oneLine(e.message)} [resident_start]\n`), 1
      try { if (Date.now() - fs.statSync(lockPath).mtimeMs > 30_000) fs.unlinkSync(lockPath) } catch {} // 띄우다 죽은 쪽의 낡은 잠금
      await sleep(100)
      r = await call()
    }
  }
  const release = () => { if (lock === null) return; try { fs.closeSync(lock) } catch {} try { fs.unlinkSync(lockPath) } catch {} lock = null }
  if (r.gone && lock !== null) {
    r = await call() // 잠금을 얻는 사이 다른 쪽이 띄웠을 수 있다
    if (!r.gone) release()
  }
  if (r.gone && lock !== null) {
    try {
    // 없거나 낡은 소켓: 새로 띄운다. 먼저 앱이 떠 있는지 본다.
    const probe = await send({ op: 'space-list' })
    if (probe.down) return err.write('mab js: 앱이 꺼져 있습니다. my-agent-browser 폴더에서 `npm start` 로 앱을 띄운 뒤 다시 하세요. [app_down]\n'), 3
    let space = p.space
    if (!space) {
      const made = await send({ op: 'space-create', name })
      if (!made.ok) return err.write(`mab js: ${oneLine(made.error)} ${errorTail(made)}\n`), 1
      space = made.data?.space
    }
    const s = await start(name, space)
    if (!s.ok) return err.write(`mab js: ${oneLine(s.error)} ${errorTail(s)}\n`), s.code === 'app_down' ? 3 : s.code === 'usage' ? 2 : 1
    } finally { release() }
    r = await call()
  }
  if (!r.ok) {
    err.write((r.line ?? `mab js: ${oneLine(r.error)} ${errorTail(r)}`) + '\n')
    if (r.receipt) err.write(`receipt ${JSON.stringify(r.receipt)}\n`)
    return r.exit ?? 1
  }
  if (r.out !== null && r.out !== undefined) out.write(r.out)
  return 0
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--serve') {
  serve(process.argv[3], process.argv[4]).catch((e) => { process.stdout.write(JSON.stringify({ ok: false, code: 'resident_start', error: oneLine(e?.message) }) + '\n'); process.exit(1) })
}
