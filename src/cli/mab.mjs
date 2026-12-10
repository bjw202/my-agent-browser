// mab 명령줄: 앱 안 소켓 서버에 JSON 한 줄을 보내고 답을 찍는다. 다리 주소는 받지도 보내지도 않는다.
// 종료 코드: 0 성공, 1 명령 실패, 2 쓰는 법 잘못, 3 앱이 꺼져 있음.
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { MAX_TIMER_MS, NEED_TAB, USE_UPLOAD, WAIT_HUMAN_DEFAULT_MS, engineView, errorTail } from '../main/commands.mjs'
import { isSiteName, socketPath } from '../main/paths.mjs'
import { COMMANDS } from '../main/strict.mjs'

export const HELP = `mab — my-agent-browser 를 명령줄로 조종합니다 (앱을 먼저 npm start 로 띄우세요). 자세한 안내: mab skill

  mab tab list | create [--url <주소>] | close <id> | show <id>
  mab --tab <id> <명령...>              그 탭에 명령 하나 (--tab 없이는 거절)
      예) get title | snapshot -i | click "li.next a" | fill "#q" "글자" | open <주소>
          wait --url "**/done" | wait --text "끝" | eval "document.title" | screenshot a.png
          upload "#file" a.txt | download "a.pdf-link" 저장.pdf | dialog accept [글] | dialog dismiss
  mab --tab <id> wait-human [--timeout-ms ms]  사람 차례(로그인 필요)인 탭에서 사람이 "다 했음"을 누를 때까지 기다림
  mab --tab <id> handoff [메모] | takeover  이 탭을 사람에게 넘김(띠에 메모) | 스스로 넘긴 탭을 되찾음
  mab login forget                      (사람용) 앱이 남긴 내 로그인을 지움. 열린 탭 로그인은 그대로
  mab js [--timeout-ms <ms>] [파일 | -e '<코드>' | 표준 입력]  스크립트 한 번에 여러 동작 (tab("t3"), newTab(주소), tabs())

  로그인한 탭(mab tab list 에 strict)은 읽기(snapshot·get text)와 동작(click·fill·open·wait …)만 됨. eval·쿠키·저장소·get html 은 strict_tab 으로 거절 — snapshot·get text 로 하세요
  동작 답에는 일이 있을 때만 receipt 가 붙음: popups(새 창이 된 탭 id), dialog(떠 있는 대화 상자), url(바뀐 주소), downloads
  --session <이름>   탭을 만든 에이전트 이름(탭 줄에 표시). 환경 변수 MAB_SESSION 도 됨
  결과는 JSON 한 줄. 종료 코드: 0 성공, 1 실패(표준 오류에 한 줄), 2 쓰는 법 잘못·거절(--tab 없음 등), 3 앱 꺼짐`

// 파일 경로를 받는 명령은 mab 를 부른 폴더 기준으로 바꾼다(앱은 다른 폴더에서 돈다).
const WAIT_HUMAN_MAX_MS = MAX_TIMER_MS - 30_000 // 보내기 한도(기다림 + 30초)도 타이머 한도 안에 둔다
const TIMEOUT_CMDS = new Set(['open', 'back', 'forward', 'reload', 'click', 'dblclick', 'hover', 'press', 'key', 'select', 'check', 'uncheck', 'wait'])
const PATH_ARG = { screenshot: 1, pdf: 1, download: 2, upload: 2 }

export function parseArgs(argv, env = process.env) {
  const rest = []
  let tab = null
  let session = env.MAB_SESSION?.trim() || null
  let url = null
  let label
  let labelMissing = false
  // mab 자기 옵션(--tab, --session)은 명령 이름 앞과 명령 끝 쪽 꼬리에서만 읽는다. 명령 인자 가운데의 글자(예: fill 에 넣을 "--tab")는 건드리지 않는다.
  const own = (a) => a === '--tab' || a === '--session' || a.startsWith('--tab=') || a.startsWith('--session=')
  const take = (a, next) => {
    if (a === '--tab') return (tab = next ?? ''), 2
    if (a.startsWith('--tab=')) return (tab = a.slice(6)), 1
    if (a === '--session') return (session = next ?? ''), 2
    return (session = a.slice(10)), 1
  }
  let i = 0
  while (i < argv.length && own(argv[i])) i += take(argv[i], argv[i + 1])
  // 상주 실행(--keep·--stop·--list)은 이번 판에서 꺼 둠(주인 결정 2026-12-10, docs/NEXT.md). 공통 꼬리 처리가 값으로 먹기 전에, 원래 인자 그대로에서 먼저 거절한다.
  // js 명령 뒤 어느 자리든(-e 바로 뒤, --tab·--session 뒤 포함) 정확히 --keep·--stop·--list 이거나 =값 꼴이면 거절. 코드 글 안에 낱말이 든 것은 옵션이 아니다.
  if (argv[i] === 'js' && argv.slice(i + 1).some((a) => /^--(keep|stop|list)(=|$)/.test(a))) return { error: "상주 실행(mab js --keep·--stop·--list)은 이번 판에서 꺼 둔 기능입니다. 쓰는 법: mab js -e '<코드>' (한 번 호출)", code: 'feature_off' }
  const body = argv.slice(i)
  // 꼬리: 맨 끝의 "--tab <id>" / "--session <이름>" 쌍(에이전트가 뒤에 붙이는 버릇)
  let end = body.length
  for (;;) {
    if (end >= 2 && (body[end - 2] === '--tab' || body[end - 2] === '--session')) take(body[end - 2], body[end - 1]), (end -= 2)
    // --label(동작 설명)도 --tab 처럼 꼬리에서만 읽는다. 맨 끝이 값 없는 --label 이면 값이 빠진 것.
    else if (end >= 2 && body[end - 2] === '--label') (label = body[end - 1]), (end -= 2)
    else if (end >= 1 && body[end - 1].startsWith('--label=')) (label = body[end - 1].slice(8)), (end -= 1)
    else if (end >= 1 && body[end - 1] === '--label') (labelMissing = true), (end -= 1)
    else if (end >= 1 && /^--(tab|session)=/.test(body[end - 1])) take(body[end - 1]), (end -= 1)
    else break
  }
  rest.push(...body.slice(0, end))
  if (labelMissing || (label !== undefined && !label.trim())) return { error: '--label 에 값이 없습니다. 쓰는 법: --label "<짧은 설명>" (예: mab --tab t1 click "#b" --label "제출 단추 누름")' }
  if (label !== undefined && (['js', 'skill', 'login', 'space', 'wait-human', 'handoff', 'takeover'].includes(rest[0]) || rest[0] === 'tab' && ['list', 'create', 'close', 'show', 'adopt', 'release'].includes(rest[1]))) return { error: '--label 은 탭 동작 명령(click·fill …)에만 붙입니다. 쓰는 법: mab --tab <id> click "<선택자>" --label "<짧은 설명>"' }
  if (rest.length === 0 && tab !== null) return { error: `탭 ${tab || ''} 에 보낼 명령을 적으세요 (예: mab --tab ${tab || 't1'} get title)` }
  if (rest.length === 0 || rest[0] === '--help' || rest[0] === '-h' || rest[0] === 'help') return { help: true }
  // mab js: 스크립트 한 번에 여러 동작(D-05 B). 탭은 스크립트 안에서 tab("t3") 로 적는다.
  if (rest[0] === 'js') {
    let args = rest.slice(1)
    let timeoutMs
    const i = args.findIndex((a) => a === '--timeout-ms' || a.startsWith('--timeout-ms='))
    if (i === 0) {
      const raw = args[i].includes('=') ? args[i].slice(args[i].indexOf('=') + 1) : args[i + 1]
      timeoutMs = Number(raw)
      if (raw === undefined || raw.trim() === '' || !Number.isFinite(timeoutMs) || timeoutMs <= 0) return { error: '쓰는 법: mab js --timeout-ms <밀리초, 0보다 큼> [파일 | -e \'<코드>\']' }
      args = args.filter((_, k) => k !== i && !(k === i + 1 && !args[i].includes('=')))
    }
    return { script: args, session, timeoutMs }
  }
  if (rest[0] === 'skill') {
    if (rest.length === 1) return { skill: true }
    if (rest.length > 2 || !isSiteName(rest[1])) return { error: '쓰는 법: mab skill [<사이트 이름>] (이름은 글자·숫자·-·_ 만, 첫 글자는 글자나 숫자, 32자까지)' }
    return { req: { op: 'site-guide', name: rest[1] }, plainText: true }
  }
  if (rest[0] === 'login') {
    if (rest.length === 2 && rest[1] === 'forget') return { req: { op: 'login-forget' } }
    return { error: '쓰는 법: mab login forget (앱이 남긴 내 로그인을 지웁니다)' }
  }
  // 작업 공간: space create [이름] [--url 주소] | list | finish <s> [--keep t3,t5] | handoff <s>(다음 판)
  if (rest[0] === 'space') {
    const sub = rest[1]
    const more = rest.slice(2)
    const opt = (name) => {
      const out = []
      for (let i = 0; i < more.length; i++) if (more[i] === name && more[i + 1] !== undefined) out.push(more[++i])
      return out
    }
    const plain = more.filter((x, i) => !x.startsWith('--') && !(i > 0 && more[i - 1].startsWith('--')))
    if (sub === 'create') return { req: { op: 'space-create', name: plain.join(' ') || session || undefined, url: opt('--url')[0] } }
    if (sub === 'list') return { req: { op: 'space-list' } }
    if (sub === 'reclaim' && plain.length && !opt('--into')[0]) return { error: '받을 내 작업 공간을 적으세요: mab space reclaim <탭 또는 작업 공간> --into <s> (목록: mab space reclaim)' }
    if (sub === 'reclaim') return { req: { op: 'space-reclaim', ids: plain, into: opt('--into')[0] } } // 목록(인자 없음) 또는 받기(<탭|작업 공간> --into <s>)
    if (['finish', 'handoff', 'takeover'].includes(sub)) {
      if (!plain[0]) return { error: `어느 작업 공간인지 적으세요: mab space ${sub} <s1> (목록: mab space list)` }
      // 남길 탭을 공백·= 로 적으면 말없이 닫히는 탭이 생긴다(되돌릴 수 없음, M3-1 확인): 쉼표 꼴만 받는다
      if (plain.length > 1 || more.some((x) => x.startsWith('--keep='))) return { error: '남길 탭은 쉼표로 이어 적으세요: mab space finish s1 --keep t3,t4' }
      const keep = opt('--keep').flatMap((k) => k.split(',')).map((k) => k.trim()).filter(Boolean)
      // --keep 만 적고 값을 빠뜨리면 남길 탭 없이 모두 닫힌다(Codex 리뷰): 거절한다
      if (more.includes('--keep') && !keep.length) return { error: '남길 탭을 적으세요: mab space finish s1 --keep t3,t4 (모두 닫으려면 --keep 을 빼세요)' }
      return { req: { op: `space-${sub}`, space: plain[0], keep } }
    }
    return { error: '쓰는 법: mab space create [이름] | list | finish <id> [--keep t3,t5] | reclaim [<탭|작업 공간> --into <s>]' }
  }
  if (rest[0] === 'tab' && ['list', 'create', 'close', 'show', 'adopt', 'release'].includes(rest[1])) {
    const sub = rest[1]
    const more = rest.slice(2)
    let space
    for (let i = 0; i < more.length; i++) if (more[i] === '--space') space = more[i + 1]
    if (sub === 'create') {
      for (let i = 0; i < more.length; i++) if (more[i] === '--url') url = more[++i]
      else if (more[i] === '--space') i++
      else if (!more[i].startsWith('--')) url = more[i]
      return { req: { op: 'tab-create', url, session, ...(space ? { space } : {}) } }
    }
    if (sub === 'list') return { req: { op: 'tab-list' } }
    if (sub === 'adopt') {
      const id = more.find((x, i) => !x.startsWith('--') && more[i - 1] !== '--space') ?? tab
      if (!id || !space) return { error: '쓰는 법: mab tab adopt <탭 id> --space <작업 공간 id>' }
      return { req: { op: 'tab-adopt', tab: id, space } }
    }
    const id = more.find((x) => !x.startsWith('--')) ?? tab
    if (!id) return { error: `어느 탭인지 적으세요: mab tab ${sub} <id> (열린 탭 보기: mab tab list)` }
    return { req: { op: `tab-${sub}`, tab: id } }
  }
  // D-03(A): 탭 명령에는 --tab 이 꼭 있어야 한다(앱 쪽도 같은 문구로 거절한다)
  if (!tab) return { error: NEED_TAB }
  // 사람 차례 기다리기: mab --tab t3 wait-human [--timeout-ms ms]
  if (rest[0] === 'wait-human') {
    let timeoutMs
    for (let k = 1; k < rest.length; k++) {
      const a = rest[k]
      if (a !== '--timeout-ms' && !a.startsWith('--timeout-ms=')) return { error: '쓰는 법: mab --tab <id> wait-human [--timeout-ms <밀리초>]' }
      const raw = a.includes('=') ? a.slice(a.indexOf('=') + 1) : rest[++k]
      timeoutMs = Number(raw)
      if (raw === undefined || String(raw).trim() === '' || !Number.isFinite(timeoutMs) || timeoutMs <= 0) return { error: '쓰는 법: mab --tab <id> wait-human [--timeout-ms <0보다 큰 밀리초>]' }
      timeoutMs = Math.min(timeoutMs, WAIT_HUMAN_MAX_MS) // 타이머 한도를 넘으면 곧바로 끝나므로 한도 안으로 자른다
    }
    return { req: { op: 'wait-human', tab, ...(timeoutMs ? { timeoutMs } : {}) }, sendTimeoutMs: (timeoutMs ?? WAIT_HUMAN_DEFAULT_MS) + 30_000 }
  }
  // 손으로 넘기기·되찾기(M7-5): mab --tab t3 handoff [메모] | takeover
  if (rest[0] === 'handoff') return { req: { op: 'handoff', tab, ...(rest.length > 1 ? { note: rest.slice(1).join(' ') } : {}) } }
  if (rest[0] === 'takeover') {
    if (rest.length > 1) return { error: '쓰는 법: mab --tab <id> takeover (되찾기에는 다른 인자가 없습니다)' }
    return { req: { op: 'takeover', tab } }
  }
  const args = [...rest]
  // --timeout 소수(0.5)는 엔진·앱이 예상 밖 오류를 낸다: 올림으로 정수로 만들고, 1 보다 작으면 쓰는 법 오류(M8-1-fix). 글자를 넣는 명령(fill 등)의 인자는 건드리지 않는다.
  if (TIMEOUT_CMDS.has(args[0])) {
    const ti = args.indexOf('--timeout')
    if (ti > 0 && args[ti + 1] === undefined) return { error: '--timeout 에 값이 없습니다. 쓰는 법: --timeout <1 이상의 밀리초> (예: mab --tab t1 open <주소> --timeout 5000)' }
    if (ti > 0 && args[ti + 1] !== undefined && args[ti + 1].trim() !== '') {
      const n = Number(args[ti + 1])
      if (Number.isFinite(n)) {
        if (n < 1) return { error: '쓰는 법: --timeout <1 이상의 밀리초> (예: mab --tab t1 open <주소> --timeout 5000)' }
        args[ti + 1] = String(Math.ceil(n))
      } else if (!args[ti + 1].startsWith('-')) return { error: `--timeout 값이 숫자가 아닙니다(밀리초 숫자여야 합니다). 쓰는 법: --timeout <1 이상의 밀리초> (예: mab --tab t1 open <주소> --timeout 5000)` }
    }
  }
  const at = PATH_ARG[args[0]]
  if (at && args[at] && !args[at].startsWith('-')) args[at] = path.resolve(args[at])
  if (args[0] === 'upload' && !engineView(args).slice(2).length) return { error: USE_UPLOAD }
  if (args[0] === 'upload' && args.slice(2).some((f) => f === '')) return { error: '올릴 파일 이름이 빈 문자열입니다: mab --tab <id> upload <칸> <파일>' }
  if (args[0] === 'upload') for (let i = 3; i < args.length && !args[i].startsWith('-'); i++) args[i] = path.resolve(args[i]) // 올릴 파일 여럿
  return { req: { op: 'run', tab, args, session, cwd: process.cwd(), ...(label !== undefined ? { label } : {}) } }
}

export function send(req, { sock = socketPath(), timeoutMs = 120_000 } = {}) {
  return new Promise((resolve) => {
    const c = net.createConnection(sock)
    let buf = ''
    const timer = setTimeout(() => {
      c.destroy()
      resolve({ ok: false, code: 'app_timeout', error: `앱이 ${timeoutMs / 1000}초 안에 답하지 않았습니다` })
    }, timeoutMs)
    c.setEncoding('utf8')
    c.on('connect', () => c.write(JSON.stringify(req) + '\n'))
    c.on('data', (d) => (buf += d))
    c.on('end', () => {
      clearTimeout(timer)
      try {
        resolve(JSON.parse(buf))
      } catch {
        resolve({ ok: false, code: 'bad_reply', error: '앱의 답을 읽지 못했습니다' })
      }
    })
    c.on('error', (e) => {
      clearTimeout(timer)
      resolve({ ok: false, down: ['ENOENT', 'ECONNREFUSED'].includes(e.code), error: e.message })
    })
  })
}

// mab 가 해석한 명령 이름: 앞쪽 --tab·--session 을 건너뛴 첫 낱말(없거나 도움말 꼴이면 help). 인자·값은 담지 않는다.
export function commandNameOf(argv) {
  let i = 0
  while (i < argv.length) {
    const a = String(argv[i])
    if (a === '--tab' || a === '--session') i += 2
    else if (a.startsWith('--tab=') || a.startsWith('--session=')) i += 1
    else break
  }
  const first = argv[i] === undefined ? '' : String(argv[i])
  const name = first === '' || first === '--help' || first === '-h' || first === 'help' ? 'help' : first
  return nameOf(name)
}

// M12-audit3 #4: 기록의 name·code 는 고정 낱말만 적는다(모르는 글은 OTHER). 입력 글이 기록으로 새지 않게.
const OTHER = 'other'
// 이름: mab 가 직접 해석하는 첫 낱말 + 엔진 명령 분류표(strict.mjs COMMANDS)의 이름들. 새 명령이 분류표에 생기면 같이 는다.
// 낱말 목록은 이 모듈 안에서만 보이고 내보내지 않는 얼린 배열이다(바깥에서 바꿀 길 없음).
const knownNames = Object.freeze(['help', 'js', 'skill', 'login', 'space', 'tab', 'wait-human', 'handoff', 'takeover', ...Object.keys(COMMANDS)])
// 코드: mab·앱·스크립트 실행기가 실제로 내는 오류 코드(commands·mab·script·앱 쪽 code 글)
const knownCodes = Object.freeze(['ambiguous', 'app_down', 'app_timeout', 'bad_reply', 'command_timeout', 'dialog_changed', 'dialog_lock_busy', 'dialog_open', 'doc_changed', 'download_pending', 'engine_error', 'eval_timeout', 'feature_off', 'human_turn', 'leave_blocked', 'login_forget_failed', 'login_keep_off', 'nav_timeout', 'navigating', 'need_tab', 'no_dialog', 'no_option', 'no_tab', 'not_found', 'not_found_quiet', 'not_ready', 'not_reclaimable', 'save_failed', 'script_error', 'script_timeout', 'script_unreadable', 'secret_input', 'secret_script', 'secret_unreadable', 'select_mismatch', 'site_bad', 'site_not_found', 'strict_tab', 'tab_limit', 'tab_open_failed', 'unreadable', 'unsupported', 'usage', 'wait_timeout'])
const nameOf = (n) => (knownNames.includes(n) ? n : OTHER)
export const recordCode = (c) => (c === null ? null : knownCodes.includes(c) ? c : OTHER)

// 환경 변수 MAB_CMD_RECORD=<파일> 이 있을 때만, 어떤 길로 끝나든 {name, code, exit} 한 줄을 0600 으로 덧붙인다(인자·값·출력 글은 넣지 않는다: 비밀 통로가 되지 않게). 쓰기 실패는 무시.
function appendRecord(file, name, code, exit) {
  try {
    const fd = fs.openSync(file, 'a', 0o600)
    try { fs.fchmodSync(fd, 0o600); fs.writeSync(fd, JSON.stringify({ name, code, exit }) + '\n') } finally { fs.closeSync(fd) }
  } catch {}
}

export async function main(argv = process.argv.slice(2), io = {}) {
  const file = process.env.MAB_CMD_RECORD
  if (!file) return mainRun(argv, io, () => {})
  let code = null
  let exit = 1
  try {
    exit = await mainRun(argv, io, (c) => { code = typeof c === 'string' ? c : null })
    return exit
  } finally {
    appendRecord(file, commandNameOf(argv), recordCode(code), exit)
  }
}

// mab js 기록 code: 종료 코드 → 고정 낱말(닫힌 범위). 스크립트가 만든 글은 들어올 길이 없다.
function jsExitWord(exit) {
  switch (exit) {
    case 3: return 'app_down'
    case 2: return 'usage'
    default: return 'other'
  }
}

async function mainRun(argv, { out = process.stdout, err = process.stderr }, note) {
  const p = parseArgs(argv)
  if (p.help) return out.write(HELP + '\n'), 0
  if (p.skill) {
    const { SKILL, siteListLine } = await import('./skill.mjs')
    // M12-8 must 2: 사이트 이름 목록은 앱의 응답 관문을 지난 것만 싣는다(디스크를 직접 읽지 않음, 앱이 꺼져 있으면 줄 없음)
    const sl = await send({ op: 'site-list' }, { timeoutMs: 5000 })
    const names = sl.ok && Array.isArray(sl.data?.names) ? sl.data.names.filter((n) => typeof n === 'string') : []
    return out.write(SKILL + siteListLine(names)), 0
  }
  if (p.error) return note(p.code ?? (p.error === NEED_TAB ? 'need_tab' : 'usage')), err.write(`mab: ${p.error.split('\n')[0]} ${errorTail({ code: p.code ?? (p.error === NEED_TAB ? 'need_tab' : 'usage') })}\n`), 2
  if (p.script) {
    const { readScript, runScript } = await import('./script.mjs')
    let code
    try {
      code = readScript(p.script)
    } catch (e) {
      return note('script_unreadable'), err.write(`mab js: 스크립트를 읽지 못했습니다 (${String(e.message).replace(/\s*[\r\n]+\s*/g, ' ')}) [script_unreadable]\n`), 2
    }
    try {
      // 사람을 기다리는 걸음은 소켓 시간 한도를 그 기다림에 맞춘다
      const stepSend = (req) => send(req, req?.op === 'wait-human' ? { timeoutMs: Math.min(req.timeoutMs ?? WAIT_HUMAN_DEFAULT_MS, WAIT_HUMAN_MAX_MS) + 30_000 } : undefined)
      await runScript(code, { send: stepSend, session: p.session, out, timeoutMs: p.timeoutMs })
      return 0
    } catch (e) {
      // 기록 code 는 종료 코드에서만 정한다: 스크립트가 던진 오류의 code 글은 기록에 쓰지도 비교하지도 않는다(감사5 must 4). switch 는 바뀔 수 있는 내장 메서드를 부르지 않는다.
      const exit = e?.code === 'app_down' ? 3 : e?.code === 'need_tab' || e?.code === 'usage' ? 2 : 1
      note(jsExitWord(exit))
      err.write(`mab js: ${String(e?.message ?? e).split('\n')[0]} ${errorTail({ code: e?.code ?? 'script_error', url: e?.url, committed: e?.committed, stopped: e?.stopped, dialog: e?.dialog, reason: e?.reason, late: e?.late })}\n`)
      if (e?.receipt) err.write(`receipt ${JSON.stringify(e.receipt)}\n`)
      return exit
    }
  }
  const res = await send(p.req, p.sendTimeoutMs ? { timeoutMs: p.sendTimeoutMs } : undefined)
  if (res.down) {
    note('app_down')
    err.write('mab: 앱이 꺼져 있습니다. my-agent-browser 폴더에서 `npm start` 로 앱을 띄운 뒤 다시 하세요. [app_down]\n')
    return 3
  }
  if (!res.ok) {
    note(res.code)
    err.write(`mab: ${res.tab ? `[${res.tab}] ` : ''}${String(res.error ?? '알 수 없는 오류').split('\n')[0]} ${errorTail(res)}\n`)
    return res.code === 'usage' || res.code === 'need_tab' ? 2 : 1
  }
  if (p.plainText) return out.write(`${String(res.data?.text ?? '')}\n${res.data?.warn ? `${res.data.warn}\n` : ''}`), 0
  out.write(JSON.stringify(res.data ?? null) + '\n')
  return 0
}
