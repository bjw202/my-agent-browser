// mab 요청을 탭 관리(tabs)와 엔진(engine)으로 나눠 보낸다. 요청 꼴: { op, tab, args, url, session, cwd }.
// 결과 꼴: { ok: true, data } | { ok: false, error, code? }

import { AsyncLocalStorage } from 'node:async_hooks'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { clipMark, createFrameLink, DEADLINE_MSG, resolveClips } from './frames.mjs'
import { HUMAN_TAB, Spaces, spaceMaxTabs } from './spaces.mjs'
import { isSiteName, needsSelectAllAssist, resolveControlOrMeta, siteNames, sitesDir as defaultSitesDir } from './paths.mjs'
import { allTabsMessage, classify, strictMessage, unknownMessage } from './strict.mjs'

const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}

// M11-3(G9): 누르면 파일 고르기 창이 열리는 단추(input 이 숨은 올리기 단추)에 정한 파일을 넣는 꼴
export const USE_PICK = '쓰는 법: mab --tab <id> pick <누를 곳> <파일> [파일 …]'
export const USE_UPLOAD = '쓰는 법: mab --tab <id> upload <칸> <파일> [파일 …]'
const NO_TAB_HINT = '열린 탭 보기: mab tab list'
// D-03(A): 탭을 적지 않은 명령은 거절한다. "지금 탭"으로 보내면 여러 에이전트가 서로의 탭을 읽는다(판정 보고에서 관찰).
export const NEED_TAB = `어느 탭인지 --tab <id>로 적으세요 (${NO_TAB_HINT})`

// 엔진에 넘기지 않는 옵션: 세션 이름·연결 대상·브라우저 띄우기를 바꾸면 이 탭이 아닌 곳에 붙거나,
// 이 앱이 닫지 못하는 데몬이 생기거나, 주인의 Chrome 을 건드릴 수 있다(M0-4 리뷰).
const BLOCKED_OPTIONS = new Set([
  '--session', '--namespace', '--cdp', '--cdp-headers', '--auto-connect', '--no-auto-connect', '--profile', '--state', '--session-name',
  '--headed', '--executable-path', '--extension', '--args', '--init-script', '--enable', '--allow-file-access',
  '-p', '--provider', '--device', '--engine', '--config', '--capture', '--proxy', '--proxy-bypass',
])
// 엔진에 넘기지 않는 명령: 조종 주소를 돌려주거나(get cdp-url), 다른 브라우저에 붙거나(connect), 토큰 없는 포트를 연다(stream, dashboard).
const BLOCKED_COMMANDS = new Set(['connect', 'stream', 'dashboard', 'session', 'install', 'upgrade', 'mcp'])
// 엔진의 tab 명령은 엔진 안의 번호(늘 t1 처럼 보임)를 돌려줘, 에이전트가 mab 탭 id 로 착각하면 남의 탭으로 간다(M1-3 리뷰).

// `text=보이는 글` 선택자: 엔진은 CSS·@ref·xpath 만 알아 이 꼴은 엔진의 find text <글> <동작> 으로 바꾼다.
// 한 줄 명령과 mab js 가 같은 길을 타도록 앱에서 바꾸고, 바꾼 뒤의 인자로 막기 검사를 한다(M2 리허설).
const TEXT_ACTIONS = new Set(['click', 'dblclick', 'hover', 'focus', 'fill', 'type', 'check', 'uncheck'])
export function textSelector(args) {
  const m = TEXT_ACTIONS.has(args[0]) && /^text=(.+)$/s.exec(args[1] ?? '')
  return m ? ['find', 'text', m[1].replace(/^"(.*)"$/s, '$1'), args[0], ...args.slice(2)] : args
}

// `loc=` 선택자(M10-4, G12·G18): 스냅숏 줄의 `loc=href:…`·`loc=css:…`·`loc=role:역할[name="…"]` 를 그대로 받는다.
// text= 와 같은 길: 앱이 엔진이 아는 꼴(CSS, 또는 엔진의 find role)로 바꾸고, 바꾼 뒤의 인자로 막기 검사(비밀번호 칸 입력·사람 차례·엄격 탭·대화 상자)를 한다. 바꾸기 전 글자로만 검사하는 길은 없다.
// 쪽 DOM 에 표지를 붙이지 않는다(바꾼 선택자는 엔진이 찾는다). 못 바꾸는 꼴(모르는 종류·칸 안·못 쓰는 동작)은 엔진에 생 글자로 보내지 않고 한 줄로 거절한다.
const LOC_CSS_ACTIONS = new Set([...TEXT_ACTIONS, 'scrollintoview'])
const LOC_FIND_ACTIONS = new Set(['click', 'fill', 'check', 'hover']) // 엔진 find 가 아는 동작(엔진 도움말 0.43.0)
export const LOC_USAGE = '`loc=` 는 click·dblclick·hover·focus·fill·type·check·uncheck·scrollintoview 의 첫 선택자 자리에만 쓰고, 꼴은 loc=href:<주소> · loc=css:<CSS> · loc=role:<역할>[name="<이름>"] 입니다(snapshot 줄의 loc= 를 그대로 복사)'
const cssStr = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
// 돌려주는 것: loc 를 쓰지 않았으면 null, 바꿨으면 { args }, 거절이면 { error }
export function locSelector(args) {
  const first = args[1]
  if (typeof first !== 'string' || !first.startsWith('loc=')) return null
  if (!LOC_CSS_ACTIONS.has(args[0])) return { error: LOC_USAGE }
  const m = /^loc=(href|css|role):(.*)$/s.exec(first)
  if (!m || m[2] === '') return { error: LOC_USAGE }
  const rest = args.slice(2)
  if (m[1] === 'href') return { args: [args[0], `a[href="${cssStr(m[2])}"]`, ...rest] }
  if (m[1] === 'css') return m[2].startsWith('-') || m[2].startsWith('@') ? { error: LOC_USAGE } : { args: [args[0], m[2], ...rest] }
  const r = /^([A-Za-z][\w-]*)\[name="(.*)"\]$/s.exec(m[2])
  if (!r || r[2] === '') return { error: LOC_USAGE }
  if (!LOC_FIND_ACTIONS.has(args[0])) return { error: `loc=role: 은 click·fill·check·hover 에만 됩니다(엔진 find 가 아는 동작). ${args[0]} 는 loc=css: 나 snapshot 의 ref 로 하세요` }
  return { args: ['find', 'role', r[1], args[0], ...rest, '--name', r[2], '--exact'] }
}

// `선택자 >> nth=N`(M10-5, G15): 여러 개 걸린 선택자에서 몇째인지 고른다(0부터). 엔진은 이 꼴을 모르므로 엔진이 아는 `find nth N 선택자 동작` 으로 바꾼다(바꾼 뒤 인자로 막기 검사).
// 쓰지 못하는 동작과 다른 `>>` 꼴은 엔진에 생 글자로 보내지 않고 한 줄로 거절한다.
const NTH_ACTIONS = new Set(['click', 'fill', 'check', 'hover'])
export const LOC_IN_FRAME_MSG = '칸을 고른 상태에서는 loc= 를 쓰지 않습니다(loc= 는 주 문서 snapshot 줄에서 받은 것이라 칸 안의 같은 선택자는 다른 요소입니다). mab --tab <id> frame main 으로 나온 뒤 쓰거나, 칸 안에서는 snapshot 의 @ref 를 쓰세요'
export const NTH_USAGE = '`선택자 >> nth=N` 은 click·fill·check·hover 의 첫 선택자 자리에만 쓰고 N 은 0부터 셉니다(예: click "li.item >> nth=2"). 다른 동작은 snapshot 의 @ref 를 쓰세요'
export function nthSelector(args) {
  const first = args[1]
  if (typeof first !== 'string' || !first.includes(' >> ') || !(TEXT_ACTIONS.has(args[0]) || args[0] === 'scrollintoview')) return null
  const m = /^(.+?) >> nth=(\d{1,4})$/s.exec(first)
  if (!m || /^(@|text=|loc=)/.test(m[1]) || m[1].includes(' >> ')) return { error: NTH_USAGE }
  if (!NTH_ACTIONS.has(args[0])) return { error: NTH_USAGE }
  return { args: ['find', 'nth', m[2], m[1], args[0], ...args.slice(2)] }
}

// 로그인한 탭은 snapshot --frame 을 거절한다: 한 칸만 보는 길을 한 줄로 알려 준다(M9-3). 사람 차례인 탭은 그 길(frame)도 거절이라 안내하지 않는다(M9-6)
const STRICT_FRAME_HINT = ' 한 칸만 보려면 mab --tab <id> frame @eN(칸 머리 줄의 ref) 뒤 snapshot, 돌아오기는 frame main'
const STATE_MSG = '쿠키·저장소 값이 든 파일을 만드는 state save·show 는 쓰지 않습니다(로그인 값이 새기 때문). 이름이 필요하면 mab --tab <id> cookies get / storage local 로 이름만 보세요'
const CLEAR_MSG_COOKIES = '쿠키 전체 지우기는 사람의 로그인까지 풀리므로 쓰지 않습니다. 쿠키 하나만 없애려면 mab --tab <id> cookies set <이름> "" --expires 1 (과거 시각) 로 하세요'
const CLEAR_MSG_STORAGE = (t) => `저장소 전체 지우기는 사람의 로그인까지 풀리므로 쓰지 않습니다. 키 하나만 지우려면 mab --tab <id> eval "${t === 'session' ? 'sessionStorage' : 'localStorage'}.removeItem('<키>')" 로 하세요`

// 엔진 공통 옵션(엔진 도움말 0.43.0). 엔진은 이 옵션을 명령 어디에 적어도 먼저 빼고 읽으므로, 앱의 막기·거절 판정도 같은 꼴로 본다(M4-4 리뷰 must 1).
const VALUE_FLAGS = new Set([
  '--session', '--namespace', '--executable-path', '--extension', '--init-script', '--enable', '--args', '--user-agent', '--proxy', '--proxy-bypass',
  '--ca-cert', '--hide-scrollbars', '-p', '--provider', '--device', '--cdp', '--cdp-headers', '--color-scheme', '--download-path', '--max-output',
  '--allowed-domains', '--capture', '--action-policy', '--confirm-actions', '--idle-timeout', '--engine', '--model', '--config', '--screenshot-dir',
  '--screenshot-quality', '--screenshot-format', '--input-mode', '--headers', '--profile', '--state', '--restore', '--restore-save', '--restore-check-url',
  '--restore-check-text', '--restore-check-fn', '--session-name',
])
const BOOL_FLAGS = new Set([
  '--json', '--annotate', '--webgpu', '--no-webmcp', '--pin-tab', '--no-pin-tab', '--ignore-https-errors', '--no-ca-cert', '--use-system-ca',
  '--headed', '--no-auto-dialog', '--relaunch', '--debug', '--confirm-interactive', '--content-boundaries', '--no-auto-connect', '--auto-connect', '-v', '-q',
])
// 명령 이름 뒤에서 엔진 공통 옵션을 뺀 "명령과 위치 인자"(명령 자기 옵션 --timeout 등은 남는다). 판정에만 쓰고 엔진에는 원래 인자를 보낸다.
export function engineView(args) {
  const out = [args[0]]
  for (let i = 1; i < args.length; i++) {
    const a = String(args[i])
    const name = a.split('=')[0]
    if (a.includes('=') && (VALUE_FLAGS.has(name) || BOOL_FLAGS.has(name))) continue
    if (VALUE_FLAGS.has(a)) {
      if (a !== '--restore' || (args[i + 1] !== undefined && !String(args[i + 1]).startsWith('-'))) i++
      continue
    }
    if (BOOL_FLAGS.has(a)) {
      if (a === '--headed' && /^(true|false)$/.test(args[i + 1] ?? '')) i++
      continue
    }
    out.push(a)
  }
  return out
}
// 줄바꿈은 빈칸으로(오류는 한 줄: 명령줄은 첫 줄만 읽으므로 안내가 잘리지 않게)
const oneLine = (t) => String(t ?? '').replace(/\s*[\r\n]+\s*/g, ' ').trim()
// M11-1(G47): 잘못된 인자에 붙이는 바른 꼴(자주 틀리는 명령만, 엔진 도움말은 베끼지 않는다)
const FORMS = {
  click: '<선택자|@ref>',
  fill: '<선택자|@ref> <글>',
  select: '<선택자|@ref> <값>',
  wait: '<선택자|ms> | --url <무늬> | --text <글> | --load',
  open: '<주소>',
  dialog: 'accept [글] | dismiss | status',
}
const MIN_VIEW = { pick: 3, click: 2, fill: 3, select: 3, wait: 2, open: 2, hover: 2, press: 2, get: 2, check: 2, uncheck: 2, dblclick: 2, type: 3 }
FORMS.hover = '<선택자|@ref>'
FORMS.pick = '<누를 곳> <파일> [파일 …]'
FORMS.press = '<키>'
FORMS.get = '<title|url|text|value …> [선택자|@ref]'
FORMS.check = '<선택자|@ref>'
FORMS.uncheck = '<선택자|@ref>'
FORMS.dblclick = '<선택자|@ref>'
FORMS.type = '<선택자|@ref> <글>'
// 위치 인자를 셀 때 명령 자기 옵션 --timeout(값 포함)·--new-tab 은 뺀다. 끝에 값 없이 남은 --timeout 은 빠진 인자로 본다.
const ownOptsOut = (view) => {
  const out = []
  let dangling = false
  for (let i = 0; i < view.length; i++) {
    const a = String(view[i])
    if (a === '--timeout') { if (i + 1 >= view.length || String(view[i + 1]).startsWith('-')) dangling = true; else i++; continue }
    if (a.startsWith('--timeout=') || a === '--new-tab') continue
    out.push(view[i])
  }
  return { out, dangling }
}
// M11-2: select --index / 없는 항목 목록, screenshot --clip 의 쓰는 법과 인자 읽기
const SELECT_USE = (id) => `쓰는 법: mab --tab ${id} select <선택자|@ref> <값|보이는 글> 또는 select <선택자|@ref> --index <N(0부터)>`
const CLIP_USE = (id) => `쓰는 법: mab --tab ${id} screenshot --clip <x,y,너비,높이(CSS 픽셀, 지금 화면 기준)> [/절대/경로.png]`
const SELECT_LIST_SHOW = 20
const oneLineClip = (t, n) => clipMark(oneLine(t), n)
// select 의 --index 를 읽는다. 돌려줌: null(--index 없음) | { error } | { index, positional }
export function parseSelectIndex(view) {
  const at = view.findIndex((a, i) => i >= 1 && (a === '--index' || String(a).startsWith('--index=')))
  if (at < 0) return null
  const raw = view[at] === '--index' ? view[at + 1] : String(view[at]).slice(8)
  const rest = view.filter((_, i) => i >= 1 && i !== at && !(view[at] === '--index' && i === at + 1))
  const { out } = ownOptsOut(['select', ...rest])
  const positional = out.slice(1)
  if (raw === undefined || !/^\d{1,6}$/.test(String(raw))) return { error: 'bad' }
  return { index: Number(raw), positional }
}
// screenshot 의 --clip 을 읽는다. 돌려줌: null(--clip 없음) | { error } | { clip: {x,y,width,height}, path }
export function parseClipShot(view) {
  const at = view.findIndex((a, i) => i >= 1 && (a === '--clip' || String(a).startsWith('--clip=')))
  if (at < 0) return null
  const raw = view[at] === '--clip' ? view[at + 1] : String(view[at]).slice(7)
  const pos = view.filter((a, i) => i >= 1 && i !== at && !(view[at] === '--clip' && i === at + 1) && !String(a).startsWith('-'))
  if (view.some((a) => a === '--full' || a === '-f')) return { error: 'full' }
  const m = typeof raw === 'string' ? raw.split(',') : []
  const n = m.map((v) => (/^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN))
  if (n.length !== 4 || n.some((v) => !Number.isFinite(v)) || n[2] <= 0 || n[3] <= 0 || n[2] > 20000 || n[3] > 20000) return { error: 'shape' }
  if (pos.length > 1) return { error: 'extra' }
  return { clip: { x: n[0], y: n[1], width: n[2], height: n[3] }, path: pos[0] }
}
export function argShapeError(id, view) {
  const cmd = view[0]
  if (cmd === 'dialog' && !['accept', 'dismiss', 'status'].includes(view[1])) return `dialog 에 하위 명령이 없거나 틀렸습니다. 쓰는 법: mab --tab ${id} dialog ${FORMS.dialog}`
  if (cmd === 'dialog' && ((view[1] === 'accept' && view.length > 3) || (view[1] !== 'accept' && view.length > 2))) return `dialog 에 인자가 너무 많습니다. 쓰는 법: mab --tab ${id} dialog ${FORMS.dialog}`
  const own = MIN_VIEW[cmd] ? ownOptsOut(view) : null
  if (cmd === 'get' && own && ['text', 'value', 'html', 'attr', 'count', 'box', 'styles'].includes(String(view[1])) && !own.dangling && own.out.length < 3) return `get ${view[1]} 에 선택자가 없습니다. 쓰는 법: mab --tab ${id} get ${FORMS.get}`
  if (own?.dangling) return `${cmd} 의 --timeout 에 값이 없습니다(밀리초 숫자를 적으세요: --timeout 5000). 쓰는 법: mab --tab ${id} ${cmd} ${FORMS[cmd]} [--timeout <ms>]`
  if (own && own.out.length < MIN_VIEW[cmd]) return `${cmd} 에 빠진 인자가 있습니다. 쓰는 법: mab --tab ${id} ${cmd} ${FORMS[cmd]}`
  return null
}
// M11-8: 엔진의 영어 실패 글 → code(길 찾기 실패·요소 못 찾음). 그 밖은 null(engine_error 그대로).
export const engineFailKind = (text) => {
  const t = String(text ?? '')
  if (/Navigation failed:\s*net::ERR_/i.test(t)) return 'nav_failed'
  if (/Element not found|No element found|element .{0,200}not found|not found.{0,40}selector|Unable to find element|could not find element/i.test(t)) return 'not_found'
  return null
}
// 실패 답 마무리: code 가 없으면 engine_error 한 낱말, 대화 상자·사람 차례 상태 필드를 싣는다. 값은 바깥 관문(gate)을 지난 뒤 나간다.
export const failShapeWith = (tabs, mask = async (v) => v) => async (res) => {
  if (!res || res.ok !== false) return res
  const out = { ...res }
  if (typeof out.code !== 'string' || !out.code) out.code = 'engine_error'
  if (out.code === 'dialog_open' && out.dialog === undefined && out.tab) {
    const d = tabs.dialogOf?.(out.tab)
    // 글은 기존 오류 글(dialogMessage)과 같은 길로: 모든 탭의 비밀번호 칸 값을 그 자리에서 새로 읽어 가린 뒤 자른다
    if (d) out.dialog = await mask({ type: String(d.type ?? ''), ...(d.message ? { message: clipMark(oneLine(d.message), 80) } : {}), ...(d.defaultPrompt ? { defaultPrompt: clipMark(oneLine(d.defaultPrompt), 80) } : {}) })
  }
  if (out.code === 'human_turn' && out.reason === undefined && out.tab) {
    const why = tabs.humanTurnOf?.(out.tab)?.reason
    if (why) out.reason = await mask(String(why))
  }
  return out
}
// 명령줄·mab js 가 실패 줄 끝에 덧붙이는 `[code 상태…]` (한 줄, 앱이 관문을 지나 보낸 값만 읽는다)
export function errorTail(res) {
  const parts = [typeof res?.code === 'string' && res.code ? res.code : 'engine_error']
  for (const k of ['url', 'committed', 'stopped', 'dialog', 'reason', 'late']) {
    let v = res?.[k]
    if (k === 'dialog' && v && typeof v === 'object') v = v.type
    if (v === undefined || v === null || typeof v === 'object') continue
    parts.push(`${k}=${String(v).replace(/\s+/g, ' ').slice(0, 200)}`)
  }
  return `[${parts.join(' ')}]`
}
// 이 명령들은 하위 명령·선택자 자리에 모르는 옵션이 끼면 앱이 무엇을 읽을지 알 수 없어 거절한다
const GUARDED_COMMANDS = new Set(['cookies', 'storage', 'get', 'fill', 'type', 'find', 'keyboard', 'clipboard', 'upload'])

// 여러 동작 몰아 하기는 mab js 로만 한다(D-05 B). 엔진 batch 는 안쪽 명령이 위 검사를 돌아가는 구멍이라 막는다.
export function blockedReason(raw) {
  const args = engineView(raw)
  if (args[0] === 'batch') return '여러 동작은 mab js 로 몰아 하세요 (엔진의 batch 는 쓰지 않습니다). 쓰는 법: mab skill'
  if (args[0] === 'wait' && raw.includes('--download')) return '내려받기는 mab --tab <id> download <누를 곳> <저장 경로> 로 하세요'
  if (args[0] === 'tab') return '탭은 mab tab list / create / close / show 로 다루세요 (엔진의 tab 명령은 쓰지 않습니다)'
  if (GUARDED_COMMANDS.has(args[0]) && (args[1]?.startsWith('-') || ((args[0] === 'get' || args[0] === 'storage') && args[2]?.startsWith('-'))))
    return `쓰는 법: mab --tab <id> ${args[0]} <하위 명령·선택자> … (모르는 옵션은 명령 이름과 인자 사이에 두지 마세요: ${args[1]?.startsWith('-') ? args[1] : args[2]})`
  // 쿠키 칸은 모든 탭이 같이 쓴다: 전체 지우기는 사람이 한 로그인까지 푼다(G38). 엔진에는 이름 하나만 지우는 명령이 없어 대신 할 길을 적는다.
  if (args[0] === 'cookies' && args[1] === 'clear') return CLEAR_MSG_COOKIES
  if (args[0] === 'storage' && args[2] === 'clear') return CLEAR_MSG_STORAGE(args[1])
  // 엔진 state 는 쿠키·저장소 값을 파일로 내보내거나(save) 요약으로 보여 준다(show). 읽기 가림을 돌아가는 길이라 막는다.
  if (args[0] === 'state' && (args[1] === 'save' || args[1] === 'show' || args[1] === undefined)) return STATE_MSG
  if (BLOCKED_COMMANDS.has(args[0])) return `mab 에서는 쓰지 않는 명령입니다: ${args[0]}`
  if (args[0] === 'get' && args[1] === 'cdp-url') return '조종 주소는 mab 밖으로 내보내지 않습니다'
  const bad = raw.find((a) => BLOCKED_OPTIONS.has(a.split('=')[0]))
  if (bad) return `mab 에서는 쓰지 않는 엔진 옵션입니다: ${bad.split('=')[0]} (탭은 --tab 을 명령 앞에 적으세요)`
  // D-18 분류표(strict.mjs): 모든 탭에서 거절하는 칸과 표에 없는 명령(별칭·숨은 명령 포함)
  // M11-3: pick 은 분류표에 없는 앱 자체 명령이라(strict.mjs 는 그대로) 표 앞에서는 같은 누르기로 본다. 로그인한 탭 거절은 아래 strict 갈래가 따로 한다.
  const c = args[0] === 'pick' ? classify(['click', ...raw.slice(1)], ['click', ...args.slice(1)]) : classify(raw, args)
  // 쪽 안 스크립트 옵션은 run 길의 script 갈래(secret_script·secret_unreadable)가 먼저 판정한 뒤 거절한다(옛 코드가 먼저)
  if (c.tier === 'all' && c.why !== '--restore-check-fn') return allTabsMessage(c.why)
  if (c.tier === 'unknown') return unknownMessage(c.why)
  return null
}

// 답에 다리 주소의 토큰이 섞여 나오면 가린다(엔진이 오류 글에 주소를 넣는 경우까지).
export function redact(value, endpoint) {
  const token = endpoint && new URL(endpoint).pathname.replace(/^\//, '')
  if (!token) return value
  return JSON.parse(JSON.stringify(value ?? null).split(token).join('<가림>'))
}

// 비밀번호(D-10 C): 사람이 앱 창에서 친 비밀번호는 에이전트가 읽는 어떤 답에도 나가지 않고, 에이전트는 비밀번호 칸에 글을 넣지 못한다.
export const SECRET_MASK = '<비밀번호 가림>'
// 도우미 입력은 127.0.0.1·localhost·[::1] 쪽에서만(M7-3): 진짜 사이트 비밀번호 칸을 도우미로 채우지 못하게
export function isLocalOrigin(url) {
  try {
    return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(String(url)).hostname)
  } catch {
    return false
  }
}
export const HELPER_ORIGIN_MSG = '시험 도우미 입력은 127.0.0.1·localhost 쪽에서만 됩니다. 비밀번호는 사람이 직접 넣습니다'
export const SECRET_INPUT_MSG = '비밀번호는 사람이 직접 넣습니다. 사람에게 앱 창에서 직접 로그인해 달라고 말하고, 끝났다는 답을 받은 뒤 이어서 하세요'
export const FIND_FILL_REFUSED_MSG = '비밀번호 칸이 있었던 쪽에서는 find 로 칸을 찾아 채우지 않습니다. snapshot 의 ref 나 CSS 선택자로 fill 하세요'
export const INPUT_UNCONFIRMED_MSG = '비밀번호 칸이 있었던 쪽에서는 글자를 넣을 칸이 비밀번호 칸이 아님을 확인한 때만 입력합니다. 지금은 확인하지 못했습니다. 칸을 click 이나 focus 로 고르고 snapshot 으로 확인한 뒤 다시 하거나, 사람에게 앱 창에서 직접 넣어 달라고 하세요'
export const SECRET_SCRIPT_MSG = '비밀번호 칸이 있거나 사람 차례인 쪽에서는 쪽 안 스크립트(eval·wait --fn)를 돌리지 않습니다. 읽기는 snapshot·get 으로 하고, 로그인은 사람에게 앱 창에서 직접 해 달라고 한 뒤 mab --tab <id> wait-human 으로 기다리세요'
// 쪽 안에서 임의 스크립트를 돌리는 엔진 명령(엔진 도움말 0.43.0): eval(-b·--stdin 포함), wait --fn, 옵션 --restore-check-fn, webmcp invoke(쪽이 내놓은 도구 실행).
// 시작 때 끼는 init script 는 --init-script·--enable 로 이미 막혀 있다.
const isScriptCommand = (view, raw) =>
  view[0] === 'eval' || (view[0] === 'wait' && raw.some((a) => a === '--fn' || a.startsWith('--fn='))) || (view[0] === 'webmcp' && view[1] === 'invoke') || raw.some((a) => a === '--restore-check-fn' || a.startsWith('--restore-check-fn='))
export const SECRET_READ_MSG = '비밀번호 칸의 값은 읽지 않습니다. 사람에게 앱 창에서 직접 로그인해 달라고 말하고, 로그인이 끝난 뒤의 화면을 읽으세요'
const jsonEsc = (s) => JSON.stringify(s).slice(1, -1)
// 답 전체(data·error·receipt)의 글자 값에서 비밀번호를 가린다. 글자 그대로, JSON 으로 한 겹·두 겹 감싼 꼴, 주소 부호 꼴을 모두 본다.
export function maskSecrets(value, secrets, mask = SECRET_MASK) {
  const list = [...new Set((secrets ?? []).filter((x) => typeof x === 'string' && x.length > 0))]
  if (!list.length) return value
  const forms = [...new Set(list.flatMap((x) => [jsonEsc(jsonEsc(x)), jsonEsc(x), x, encodeURIComponent(x)]))].sort((a, b) => b.length - a.length)
  const clean = (v) => {
    if (typeof v === 'string') return forms.reduce((t, f) => t.split(f).join(mask), v)
    if (Array.isArray(v)) return v.map(clean)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [clean(k), clean(x)]))
    return v
  }
  return clean(value)
}
// M7-1: 쿠키·저장소 값과 로그인 표(주소의 ticket 등)는 에이전트가 읽어 옮기면 사람의 로그인을 훔치는 길이 된다(감사 ①).
export const COOKIE_MASK = '<쿠키 값 가림>'
export const STORAGE_MASK = '<저장소 값 가림>'
export const TICKET_MASK = '<표 가림>'
// 쿠키 값을 글 안에서 찾아 가릴 기준(좁힘): 로그인 쿠키(httpOnly·이름이 session/sid/token/auth 꼴 — tabs 가 {value, sensitive:true} 로 알려 줌)는 4자 이상이면 늘 가린다.
// 그 밖의 값은 모양이 무작위 꼴일 때만 가린다: 8자 이상 글자·숫자 섞임, 또는 20자 이상 한 덩어리. dashboard·dark 같은 평범한 낱말·짧은 값은 쪽 글이 망가지므로 가리지 않는다.
// 이름·도메인 같은 메타는 늘 남긴다.
const COMMON_COOKIE_VALUES = /^(true|false|null|undefined|none|yes|no|on|off|ko|en|ko-kr|en-us)$/i
export const maskableCookieValue = (v) => typeof v === 'string' && v.length >= 4 && !COMMON_COOKIE_VALUES.test(v) && !/^\d{1,5}$/.test(v)
export const randomLookingCookieValue = (v) => maskableCookieValue(v) && ((v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v)) || (v.length >= 20 && /^\S+$/.test(v)) || (v.length >= 8 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /[-_.=+/]|\d/.test(v)))
// 쿠키 값은 글자 그대로 말고 주소 부호를 푼 꼴도 본다(document.cookie 와 쿠키 저장소가 다르게 보일 수 있다). 항목은 글자 또는 { value, sensitive }.
export const cookieSecretForms = (values) => {
  const out = new Set()
  for (const item of values ?? []) {
    const always = item && typeof item === 'object' && item.sensitive === true
    const v = item && typeof item === 'object' ? item.value : item
    const ok = (x) => (always ? maskableCookieValue(x) : randomLookingCookieValue(x))
    if (!ok(v)) continue
    out.add(v)
    try {
      const d = decodeURIComponent(v)
      if (maskableCookieValue(d)) out.add(d)
    } catch {}
  }
  return [...out]
}
// 로그인 표 꼴 질의 이름(대소문자 무시): ticket·token·access_token·id_token·session·sessionid·sid·auth·code·key·password·pw 와 그 앞에 _·-·. 로 붙은 꼴(api_key, auth_token …)
const TICKET_NAME = '(?:[a-z0-9]+[_.-])*(?:ticket|token|access_token|id_token|session|sessionid|session_id|sid|auth|code|key|password|pw|passwd)'
const TICKET_RE = new RegExp(`([?&;#]${TICKET_NAME}=)[^&#\\s"'<>]*`, 'gi')
const TICKET_ENC_RE = new RegExp(`((?:%3F|%26|%3B|%23)${TICKET_NAME}(?:%3D|=))(?:(?!%26|%23)[^&#\\s"'<>])*`, 'gi') // 다른 주소 안에 부호로 싸여 든 꼴(next=…%3Fticket%3D…)
const USERINFO_RE = /(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s?#@"'<>]+@/gi
export const maskTicketsInString = (t) => t.replace(USERINFO_RE, `$1${TICKET_MASK}@`).replace(TICKET_RE, `$1${TICKET_MASK}`).replace(TICKET_ENC_RE, `$1${encodeURIComponent(TICKET_MASK)}`)
export function maskTickets(value) {
  const clean = (v) => {
    if (typeof v === 'string') return maskTicketsInString(v)
    if (Array.isArray(v)) return v.map(clean)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [clean(k), clean(x)]))
    return v
  }
  return clean(value)
}
// 엔진 cookies 답: 쿠키마다 name·value 가 든 개체의 value 만 가린다(이름·도메인·경로·만료·플래그는 그대로).
export function maskCookieAnswer(value) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
      if ('name' in v && 'value' in v) o.value = COOKIE_MASK
      return o
    }
    return v
  }
  return walk(value)
}
// 로그인 쿠키(sensitive) 값이 짧거나 흔한 낱말이라 글 어디서나 가리면 쪽 글이 망가지는 경우(M7-7 must 2 나): 쿠키 꼴 문맥에서만 가린다.
//  - `이름=값` 꼴(document.cookie·Set-Cookie·주소 질의), 그리고 글자 값 전체가 그 값과 같을 때. 값 하나가 늘 가릴 만하면(maskableCookieValue) 위의 글 어디서나 가림이 이미 한다.
export const cookieContextForms = (items) => {
  const out = new Set()
  for (const item of items ?? []) {
    if (!item || typeof item !== 'object' || item.sensitive !== true) continue
    const v = item.value
    if (typeof v === 'string' && v.length > 0 && v.length <= 256 && !maskableCookieValue(v)) out.add(v)
  }
  return [...out]
}
export function maskCookieContext(value, forms, mask = COOKIE_MASK) {
  if (!forms?.length) return value
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`([A-Za-z0-9_.%\\-]+=)(?:${forms.map(esc).join('|')})(?![A-Za-z0-9_.%\\-])`, 'g')
  const set = new Set(forms)
  const clean = (v) => {
    if (typeof v === 'string') return set.has(v) ? mask : v.replace(re, `$1${mask}`)
    if (Array.isArray(v)) return v.map(clean)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)]))
    return v
  }
  return clean(value)
}
// 저장소 값(M7-8 관문): 탭이 알려 준 localStorage·sessionStorage 값 가운데 무작위 꼴(쿠키와 같은 잣대)만 글 어디서나 가린다. JSON 으로 든 값은 안쪽 글자 값도 본다.
export const storageSecretForms = (values) => {
  const out = new Set()
  const add = (x) => {
    if (typeof x !== 'string') return
    if (randomLookingCookieValue(x)) out.add(x)
    try {
      const d = decodeURIComponent(x)
      if (d !== x && randomLookingCookieValue(d)) out.add(d)
    } catch {}
  }
  const walk = (x, depth) => {
    if (typeof x === 'string') {
      add(x)
      if (depth < 3 && /^\s*[[{]/.test(x)) {
        try {
          walk(JSON.parse(x), depth + 1)
        } catch {}
      }
    } else if (depth < 6 && Array.isArray(x)) x.forEach((y) => walk(y, depth + 1))
    else if (depth < 6 && x && typeof x === 'object') Object.values(x).forEach((y) => walk(y, depth + 1))
  }
  for (const v of values ?? []) walk(v, 0)
  return [...out]
}
// 가림 정책 하나(M7-15 must 3): 응답 관문(createHandler 의 gate)과 앱 기록(tabs.scrub)이 같은 순서·같은 도구로 가린다. 가림 범위는 넓히지 않는다.
// 재료: tokens 다리 토큰, passwords 비밀번호 칸 값, cookies 글 어디서나 가릴 쿠키 값 꼴, context 쿠키 꼴 문맥에서만 가릴 값, storage 저장소 값 꼴, tickets 주소에서 본 표 값.
// (잠긴 시험 .rail/check/M7-12/m12-mask-assertions 가 이 본문의 줄을 글자 그대로 찾아 망가뜨리므로 줄 모양·들여쓰기를 바꾸지 않는다.)
export const maskPolicy = {
  apply(value, { tokens = [], passwords = [], cookies = [], context = [], storage = [], tickets = [] } = {}) {
    let v = maskSecrets(value, tokens, '<가림>')
    v = maskSecrets(v, passwords)
    v = maskSecrets(v, cookies, COOKIE_MASK)
    v = maskCookieContext(v, context)
    v = maskSecrets(v, storage, STORAGE_MASK)
    v = maskSecrets(v, [...tickets], TICKET_MASK)
    return maskTickets(v)
  },
}
// 주소에서 본 로그인 표 값(M7-8 관문이 기억해 두고, 표 이름 없이 다른 글에 나와도 가린다)
const TICKET_VALUE_RE = new RegExp(`[?&;#]${TICKET_NAME}=([^&#\\s"'<>]+)`, 'gi')
export function ticketValuesIn(value, out = new Set()) {
  const walk = (v) => {
    if (typeof v === 'string') {
      for (const m of v.matchAll(TICKET_VALUE_RE)) if (m[1].length >= 6 && !m[1].startsWith('<')) out.add(m[1])
    } else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(value)
  return out
}
// 엔진 storage 읽기 답: 키 이름에 기대지 않고 답의 모양으로 값 자리를 모두 가린다.
// 목록 { data: { 키: 값 … } } 는 (data 아래) 항목 값 전부, 단일 { key, value } 는 value, 항목 배열 [{ key, value }] 은 각 value 를 가린다.
// 키 이름이 key·value·data 여도 다른 항목 값이 새지 않는다: 항목 개체(값이 글자뿐인 개체)는 이름과 상관없이 모든 글자 값을 가린다.
export function maskStorageAnswer(value, { list = false } = {}) {
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x)
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk)
    if (!isObj(v)) return v
    const prim = Object.keys(v).filter((k) => !(v[k] && typeof v[k] === 'object'))
    // 단일 항목 { key, value }: 글자 값은 key·value 뿐일 때만(엔진이 lifecycle 같은 개체를 더 붙여도 같다). key 는 저장소 키 이름이라 남긴다.
    // list: 목록 명령(보낸 명령으로 안다)이면 모양으로 짐작하지 않고 글자 값을 모두 가린다 — 키 이름이 key·value 둘뿐인 목록이 단일 항목 꼴과 같아 보이는 일(M7-7 must 1)
    const pair = !list && prim.length === 2 && prim.includes('key') && prim.includes('value') && typeof v.key === 'string'
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      if (x && typeof x === 'object') return [k, walk(x)]
      if (pair && k === 'key') return [k, x]
      return [k, typeof x === 'string' ? STORAGE_MASK : x] // 글자 값은 이름이 무엇이든 모두 가린다(목록 { 키: 값 } 에서 키 이름이 key·value·data 여도 같다)
    }))
  }
  return walk(value)
}
// 글자를 넣는 키인가: 한 글자(Shift+a 의 a 포함)나 Space·KeyA·Digit1 꼴
const isCharKey = (k) => {
  const last = /\+$/.test(String(k)) ? '+' : String(k).split('+').pop()
  return last.length === 1 || /^(Space|Key[A-Z]|Digit\d|Numpad\d)$/i.test(last)
}

// 대화 상자가 뜬 탭에 다른 명령을 보내면 엔진이 60초 멈추므로 곧바로 이 한 줄로 거절한다(D-07 A).
// 보이는 대화 상자 글: 탭은 넉넉히 읽은 글을 들고(관문이 잘리지 않은 글을 보게), 여기서는 표만 하고 관문이 가린 뒤 300자로 자른다(M11-7 must 4)
export const shownDialog = (d) => ({ ...d, ...(typeof d.message === 'string' ? { message: clipMark(d.message, 300) } : {}), ...(typeof d.defaultPrompt === 'string' ? { defaultPrompt: clipMark(d.defaultPrompt, 300) } : {}) })
export function dialogMessage(id, d) {
  const what = `${d.type}${d.message ? ` "${clipMark(oneLine(d.message), 80)}"` : ''}`
  return `대화 상자가 떠 있습니다 (${what}). 먼저 mab --tab ${id} dialog accept${d.type === 'prompt' ? ' [글]' : ''} 또는 dialog dismiss`
}

// 영수증(receipt)을 붙일 동작: 누르기·입력·이동처럼 새 창·대화 상자·내려받기를 부를 수 있는 것
const ACTIONS = new Set(['click', 'dblclick', 'fill', 'type', 'press', 'keyboard', 'check', 'uncheck', 'select', 'hover', 'drag', 'open', 'back', 'forward', 'reload', 'eval', 'mouse', 'find', 'upload', 'pick', 'download', 'dialog', 'scroll', 'focus', 'pushstate'])
// 풀림 알아채기(M6-2, M6-7): ACTIONS 전부를 앞뒤로 비밀번호 칸 수를 견준다(hover·scroll·focus 로도 칸이 뜰 수 있다). 읽기와 dialog status 는 따로 뺀다.
const LOGIN_WATCH = ACTIONS
// 까닭이 여럿이면 basicAuth > 401 > newPasswordField 하나
export const pickReason = (reasons) => ['basicAuth', '401', 'newPasswordField'].find((r) => reasons.includes(r)) ?? null
// 앞 셈과 뒤 셈 견주기: 늘 때만 풀림(앞 셈 0 → 1 이상 포함). 못 읽은 쪽(null)은 판정하지 않는다.
export const countGrew = (before, after) => typeof before === 'number' && typeof after === 'number' && after > before
// value 속성으로 칸을 고르는 선택자: [value], [value=…], [value^=…] 꼴(M7-13 must 2)
const VALUE_ATTR_SELECTOR = /\[\s*value\s*(?:[~|^$*]?=|\])/i
const SCROLL_RETRY = new Set(['click', 'dblclick', 'hover', 'check', 'uncheck', 'fill', 'type', 'focus', 'select'])
const NAVIGATIONS = new Set(['open', 'back', 'forward', 'reload', 'pushstate'])
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 멈춘 이동 살리기(M8-1, D-14 A): 이동 명령이 한도를 넘기면 앱이 그 탭 이동을 멈추고 실패 답(nav_timeout)에 committed·stopped·지금 주소를 싣는다.
// 기본 한도 30초: 사내 느린 화면(보통 10~20초)은 기다려 주고, 60초 넘게 멈춘 명령이 없게 한다(엔진의 명령 상한과 같은 값). 더 필요하면 --timeout <ms>.
// 엔진의 기본 적재 대기는 25초라 기본 한도보다 먼저 영어 오류로 끝난다(M8-1-fix): 그 오류도 이동 한도로 보고 같은 꼴(nav_timeout)로 바꾼다 — runWithNavLimit 끝.
// 쪽 코드 안전 시간(M8-4, G22): eval 과 wait --fn 이 끝나지 않으면 앱이 그 탭 쪽 코드를 끊고 실패 답(eval_timeout, late:true)을 낸다.
// eval 기본 10초: 쪽 안 한 줄 코드는 보통 밀리초라 10초면 충분히 길고, 막힌 고리를 에이전트가 오래 기다리지 않게 한다. --timeout <ms> 를 주면 그 값(60초를 넘지 않게).
// wait --fn 은 조건이 될 때까지 기다리는 명령이라 기본 30초(엔진 상한과 같음), --timeout 이 있으면 그 값 + 1.5초(엔진이 스스로 시간 초과를 먼저 내게), 모두 60초 이하.
export const EVAL_DEFAULT_LIMIT_MS = 10_000
const EVAL_MAX_LIMIT_MS = 60_000
const WAIT_FN_DEFAULT_LIMIT_MS = 30_000
// eval 은 엔진이 --timeout 을 모르고 코드 글자로 읽는다: 앱이 그 옵션을 안전 시간으로 가져가고 엔진에는 넘기지 않는다(wait --fn 은 엔진이 알아서 읽으므로 그대로).
// `--timeout 500` 과 `--timeout=500` 두 꼴을 같은 옵션으로 읽는다.
function timeoutOpt(args) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--timeout') return { at: i, len: 2, value: Math.ceil(Number(args[i + 1])) }
    if (typeof args[i] === 'string' && args[i].startsWith('--timeout=')) return { at: i, len: 1, value: Math.ceil(Number(args[i].slice(10))) }
  }
  return null
}
// --timeout 소수(1500.5)는 엔진·앱 안쪽 타이머가 받지 못한다(M8-6 nice 14): 모든 길(소켓·mab js·CLI)이 앱을 지나므로 여기서 정수로 올린다.
export function ceilTimeoutArgs(args) {
  const fix = (v) => (Number.isFinite(Number(v)) && String(v).trim() !== '' && Number(v) > 0 && !Number.isInteger(Number(v)) ? String(Math.ceil(Number(v))) : v)
  if (args[0] === 'fill' || args[0] === 'type' || (args[0] === 'find' && args.slice(2).some((x) => x === 'fill' || x === 'type'))) return args // 글자를 넣는 명령의 글자 인자는 건드리지 않는다(mab.mjs 와 같다)
  return args.map((a, i) => (args[i - 1] === '--timeout' ? fix(a) : typeof a === 'string' && a.startsWith('--timeout=') ? `--timeout=${fix(a.slice(10))}` : a))
}
export function engineArgsOf(args) {
  if (args[0] !== 'eval') return args
  const o = timeoutOpt(args)
  return o && Number.isFinite(o.value) ? [...args.slice(0, o.at), ...args.slice(o.at + o.len)] : args
}
export function evalLimitMs(args) {
  const isEval = args[0] === 'eval'
  const isWaitFn = args[0] === 'wait' && args.some((a) => a === '--fn' || String(a).startsWith('--fn='))
  if (!isEval && !isWaitFn) return null
  const o = timeoutOpt(args)
  const asked = o ? o.value : NaN
  const ok = Number.isFinite(asked) && asked > 0
  if (isEval) return ok ? Math.min(asked, EVAL_MAX_LIMIT_MS) : EVAL_DEFAULT_LIMIT_MS
  return ok ? Math.min(asked + 1_500, EVAL_MAX_LIMIT_MS) : WAIT_FN_DEFAULT_LIMIT_MS
}
// 쪽 코드 명령의 엔진 시간 상한: 앱 한도보다 늘 5초 길게(앱이 먼저 끊는다). 아니면 엔진 기본 상한을 따른다.
export const engineCapMs = (args) => {
  const l = evalLimitMs(args)
  return l === null ? undefined : l + 5_000
}
// 명령 하나의 마감(M9-6, D-14): 요청이 앱에 닿은 때부터 이 시간 안에 탭 자물쇠 기다림과 칸 옮기기가 끝난다(남은 몇 초는 칸에서 나오는 정리용, 합쳐 60초 안).
export const COMMAND_BUDGET_MS = 55_000
export const NAV_DEFAULT_LIMIT_MS = 30_000
const WAIT_URL_MAX_MS = 59_000
const NAV_START_MS = 150 // 누른 뒤 이동이 시작되기를 기다리는 시간
const NAV_SETTLE_MS = 100 // 멈춘 뒤 엔진 명령이 스스로 끝나기를 기다리는 시간
// 이동 중 명령 한도(M8-2, G21): 주 문서 이동이 끝나지 않은 탭에 온 명령은 이 시간까지 이동이 끝나기를 기다리고, 넘기면 엔진에 보내지 않고 `navigating` 한 줄로 돌아온다.
// 기본 5초: 에이전트가 답 한 줄을 보고 wait --load 로 더 기다릴지 reload·open 으로 다시 불러올지 곧바로 고르게 한다(느린 사내 화면은 wait --load 가 맡는다). --timeout 을 주면 그 값(60초를 넘기지 않게 30초까지).
export const NAV_WAIT_DEFAULT_MS = 5_000
const NAV_WAIT_MAX_MS = 30_000
const NAV_GRACE_MS = 1_000 // 앞 이동 명령이 엔진에 갔는데 탭이 아직 이동을 시작하지 않은 틈
export function navWaitMs(args) {
  const i = args.indexOf('--timeout')
  const asked = i >= 0 ? Math.ceil(Number(args[i + 1])) : NaN
  return Number.isFinite(asked) && asked > 0 ? Math.min(asked, NAV_WAIT_MAX_MS) : NAV_WAIT_DEFAULT_MS
}
// 이 한도에 걸리지 않는 명령: 새 이동(다시 불러오기 길), 기다리기 자체, 앱이 푸는 대화 상자
const NAV_WAIT_EXEMPT = new Set([...NAVIGATIONS, 'wait', 'dialog'])
// 이동을 일으킬 수 있는 동작 중 --timeout 을 준 것도 같은 한도를 건다(적재 중일 때만 끊는다)
const NAV_MAYBE = new Set(['click', 'dblclick', 'press', 'key', 'select', 'check', 'uncheck'])
// 동작 낱말: find 로 바뀐 text= 동작은 `find text <글> <동작>` 의 동작 자리(M8-8 must 5)
export const navVerb = (args) => (args[0] === 'find' ? args.slice(3).find((a) => NAV_MAYBE.has(a)) : args[0])
export function navLimitMs(args) {
  const i = args.indexOf('--timeout')
  const asked = i >= 0 ? Math.ceil(Number(args[i + 1])) : NaN
  const given = Number.isFinite(asked) && asked > 0
  if (NAVIGATIONS.has(args[0])) return given ? asked : NAV_DEFAULT_LIMIT_MS
  if (NAV_MAYBE.has(navVerb(args)) && given) return asked
  return null
}

// 조용하면 일찍 끊기(M8-3, G16): 요소를 찾는 명령을 --timeout 없이 보냈는데 요소가 없고 쪽이 조용하면(요청 없음·화면 변화 없음) 기본 시간(25초)을 기다리지 않는다.
// 2초: 늦게 뜨는 요소는 보통 쪽이 열린 지 1~2초 안에 생기고(흉내 사이트 2초 뒤 생김), 3초 안에 답하려면 2초 조용함 + 판정 시간이 3초 밑이어야 한다.
// 앱이 엔진에 보내기 전에 본다: 있으면 곧바로 엔진으로, 없으면 조용함을 지켜보다 생기면 엔진으로, 조용한 채 없으면 엔진에 보내지 않고 not_found_quiet.
export const QUIET_MS = 2_000
const QUIET_POLL_MS = 200
const QUIET_CAP_MS = 25_000 // 쪽이 계속 바쁜 채 요소가 안 생기면 엔진 기본 시간과 같은 때 끊는다
const QUIET_SEL1 = new Set(['click', 'dblclick', 'hover', 'focus', 'check', 'uncheck', 'fill', 'type', 'select', 'scrollintoview'])
const QUIET_GET = new Set(['text', 'value', 'attr', 'html', 'box', 'styles'])
// 대상 명령이면 앱이 풀 수 있는 선택자(스냅숏 ref @e1, find …, text= 는 위에서 find 로 바뀜)를 돌려주고, 아니면 null(엔진에 맡긴다)
export function quietTarget(args, view) {
  if (args.includes('--timeout') || args.includes('--frame')) return null // 에이전트가 시간을 골랐거나 프레임을 지정함
  const [a0, a1, a2] = view
  const sel = QUIET_SEL1.has(a0) ? a1 : a0 === 'get' && QUIET_GET.has(a1) ? a2 : null
  return typeof sel === 'string' && sel !== '' && !sel.startsWith('-') && !sel.startsWith('@') && !/^e\d+$/.test(sel) ? sel : null // @e1·e1 은 스냅숏 ref
}

// 주소 무늬: ** 는 아무 글자, * 는 / 를 뺀 글자. 무늬가 없으면 주소 전체가 같아야 한다.
export function urlMatcher(pattern) {
  const p = String(pattern)
  if (!p.includes('*')) return (u) => u === p
  const re = new RegExp('^' + p.split('**').map((part) => part.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$')
  return (u) => re.test(u)
}

// 사람 차례(M6-3, D-13 B): 풀림을 알아챈 탭을 "사람이 로그인할 차례"로 두고, 기다리는 명령(wait-human)과 "다 했음"을 이어 준다.
// 이 클래스는 Electron 을 모른다(탭 관리가 셈·주소 읽기 함수를 넣어 준다). 시험은 가짜 함수로 돈다.
export const WAIT_HUMAN_DEFAULT_MS = 30 * 60 * 1000
export const MAX_TIMER_MS = 2 ** 31 - 1 // setTimeout 한도: 넘으면 곧바로 끝난다
export const HANDOFF_NOTE_MAX = 200
export const BAND_NOTE_STILL = '아직 로그인 화면이 보입니다 — 로그인한 뒤 다시 누르세요'
export class HumanTurns {
  #turns = new Map()
  #waiters = new Map()
  constructor({ count, urlOf, onOpen, onChange, onRelease } = {}) {
    this.count = count ?? (async () => null)
    this.urlOf = urlOf ?? (() => '')
    this.onOpen = onOpen
    this.onChange = onChange
    this.onRelease = onRelease
  }
  // { before, reason, note } 또는 null
  turnOf(id) {
    return this.#turns.get(id) ?? null
  }
  // note: 띠에 보일 글(handoff 메모). 앱 기록에는 길이만 남긴다.
  open(id, reason, before, note = null) {
    const cur = this.#turns.get(id)
    if (cur) {
      // handoff 중에 로그인 꼴 까닭이 새로 오면 까닭을 그것으로 올린다: 그 뒤로는 takeover 로 못 풀고 사람의 "다 했음"만 푼다(M7-5 확인, D-13).
      // 거꾸로 로그인 꼴 차례를 handoff 로 덮어쓰지는 않는다. 올린 차례의 handoff 메모는 지운다(띠 글은 새 까닭 것).
      if (cur.reason === 'handoff' && reason !== 'handoff') {
        cur.reason = reason
        cur.note = null
        this.onOpen?.(id, cur)
        this.onChange?.(id)
      }
      return false
    }
    this.#turns.set(id, { before: before || this.urlOf(id) || '', reason, note, since: Date.now() })
    this.onOpen?.(id, this.#turns.get(id))
    this.onChange?.(id)
    return true
  }
  // 풀리면 기다리던 쪽에 { status: 'released'|'timeout'|'gone'|'none', before, now } 를 준다
  wait(id, timeoutMs = WAIT_HUMAN_DEFAULT_MS) {
    const turn = this.#turns.get(id)
    if (!turn) return Promise.resolve({ status: 'none' })
    timeoutMs = Math.min(timeoutMs, MAX_TIMER_MS)
    return new Promise((resolve) => {
      const w = { resolve, timer: null }
      w.timer = setTimeout(() => {
        this.#waiters.set(id, (this.#waiters.get(id) ?? []).filter((x) => x !== w))
        resolve({ status: 'timeout', before: turn.before })
      }, timeoutMs)
      this.#waiters.set(id, [...(this.#waiters.get(id) ?? []), w])
    })
  }
  #settle(id, out) {
    for (const w of this.#waiters.get(id) ?? []) {
      clearTimeout(w.timer)
      w.resolve(out)
    }
    this.#waiters.delete(id)
  }
  // "다 했음": 보이는 비밀번호 칸을 다시 세어 0 이면 풀고, 남으면 풀지 않고 띠 글만 바꾼다. force("그대로 넘기기")는 사람이 고른 것이라 칸이 보여도 푼다.
  async done(id, { force = false } = {}) {
    const turn = this.#turns.get(id)
    if (!turn) return { released: false, none: true }
    // 에이전트가 넘긴(handoff) 차례는 사람이 정한 것이라 보이는 칸 수와 상관없이 "다 했음"으로 푼다
    const direct = force || turn.reason === 'handoff'
    const n = direct ? null : await this.count(id)
    if (this.#turns.get(id) !== turn) return { released: true }
    if (!direct && n !== 0) {
      turn.note = BAND_NOTE_STILL
      this.onChange?.(id)
      return { released: false, remaining: typeof n === 'number' ? n : null }
    }
    this.#turns.delete(id)
    const count = direct ? await this.count(id) : n
    this.onRelease?.(id, count, turn)
    this.#settle(id, { status: 'released', before: turn.before, now: this.urlOf(id) })
    this.onChange?.(id)
    return { released: true, forced: force || undefined }
  }
  // 에이전트가 되찾기(M7-5): 스스로 넘긴(handoff) 차례만 곧바로 푼다. { released:true } | { none:true } | { refused:true, reason }
  async takeover(id) {
    const turn = this.#turns.get(id)
    if (!turn) return { none: true }
    if (turn.reason !== 'handoff') return { refused: true, reason: turn.reason }
    this.#turns.delete(id)
    this.onRelease?.(id, await this.count(id), turn) // done 처럼 로그인 셈 기준을 새로 잡는다
    this.#settle(id, { status: 'released', before: turn.before, now: this.urlOf(id) })
    this.onChange?.(id)
    return { released: true }
  }
  // 탭이 닫힘
  drop(id) {
    if (!this.#turns.delete(id)) return
    this.#settle(id, { status: 'gone' })
  }
}

// 사람 차례인 탭에서도 되는 읽기 명령(가림을 거친다). dialog 는 대화 상자 때문에 멈춘 탭을 풀 길이라 열어 둔다.
// M11-3-fix: 뒤집었다 — 쪽에 닿는 에이전트 명령은 모두 가로채기를 켠 채 돈다. 켜지 않아도 되는 읽기만 여기 이름 붙이고, 모르는(새) 명령은 켜는 쪽(닫힌 채 시작).
// 시험(tests/m11-3-fix-all-commands)이 KNOWN_COMMANDS 전체를 돌려 이 목록 밖 명령이 엔진에 갈 때 켜져 있는지 본다.
export const CHOOSER_SKIP = new Set(['get', 'is', 'snapshot', 'screenshot', 'pdf', 'tab', 'frame', 'close', 'console', 'errors', 'requests', 'har', 'doctor', 'skills', 'session'])
const HUMAN_TURN_OK = new Set(['snapshot', 'screenshot', 'get', 'is', 'dialog'])
// 엔진이 아는 명령 첫 낱말(엔진 --help 기준) + 앱이 직접 받는 낱말. 사람 차례 탭에서 이 밖의 낱말은 사람 차례 문구 대신 쓰는 법 오류로 답한다.
export const KNOWN_COMMANDS = new Set([
  'open', 'read', 'click', 'dblclick', 'type', 'fill', 'press', 'key', 'keydown', 'keyup', 'keyboard', 'hover', 'focus', 'check', 'uncheck', 'select', 'drag', 'upload', 'pick', 'download',
  'scroll', 'scrollintoview', 'wait', 'screenshot', 'pdf', 'snapshot', 'eval', 'connect', 'close', 'back', 'forward', 'reload', 'get', 'is', 'find', 'mouse', 'set', 'network',
  'route', 'unroute', 'requests', 'har', 'cookies', 'storage', 'state', 'tab', 'diff', 'trace', 'profiler', 'record', 'console', 'errors', 'highlight', 'inspect', 'clipboard',
  'stream', 'webmcp', 'flow', 'react', 'vitals', 'a11y', 'pushstate', 'removeinitscript', 'batch', 'auth', 'plugin', 'confirm', 'deny', 'session', 'skills', 'mcp', 'chat',
  'dashboard', 'dialog', 'doctor', 'install', 'upgrade', 'profiles', 'offline', 'viewport', 'media', 'text', 'role', 'visible',
])
// 사람 차례 알림 문구(순수 함수). turn 은 차례 묶음({reason, note, …}) 또는 까닭 글. 메모는 문구에 넣지 않는다.
export const humanTurnText = (id, turn) => {
  const reason = typeof turn === 'string' ? turn : turn?.reason
  return reason === 'handoff' ? `탭 ${id}: 에이전트가 넘김 — 할 일을 마친 뒤 앱의 "다 했음"을 누르세요` : `탭 ${id}: 로그인한 뒤 앱의 "다 했음"을 누르세요`
}
export const humanTurnMessage = (id, reason) =>
  reason === 'handoff'
    ? `사람 차례입니다(에이전트가 사람에게 넘김). 사람이 앱 창에서 할 일을 마치고 "다 했음"을 누를 때까지 이 탭에서는 읽기(snapshot, get, screenshot)만 됩니다. mab --tab ${id} wait-human 으로 기다리거나 mab --tab ${id} takeover 로 되찾으세요`
    : `사람 차례입니다(로그인 필요). 사람이 앱 창에서 로그인하고 "다 했음"을 누를 때까지 이 탭에서는 읽기(snapshot, get, screenshot)만 됩니다. mab --tab ${id} wait-human 으로 기다리세요`

// 글자를 넣을 수 있는 엔진 명령(엔진 도움말 0.43.0 에서 찾음): fill, type, find … fill|type, press(별칭 key), keydown, keyup,
// keyboard type|inserttext, clipboard paste. 앞의 둘(fill·type·find)은 "선택자가 비밀번호 칸인가", 나머지는 "초점이 비밀번호 칸인가"로 본다.
export const inputKind = (args) => {
  const [a0, a1] = args
  if ((a0 === 'fill' || a0 === 'type') && a1) return 'target'
  if (a0 === 'find' && args.slice(2).some((x) => x === 'fill' || x === 'type')) return 'find'
  if ((a0 === 'press' || a0 === 'key' || a0 === 'keydown' || a0 === 'keyup') && isCharKey(a1)) return 'focus'
  if (a0 === 'keyboard' && (a1 === 'type' || a1 === 'inserttext')) return 'focus'
  if (a0 === 'clipboard' && a1 === 'paste') return 'focus'
  return null
}
// 넣기 명령 한 곳(M10-7 must 8): 글자를 넣는 명령은 위 inputKind 가 null 이 아닌 것 전부이고, 엔진 직전 한 자리(frames 의 rawRun)가 이 판정으로 대상 칸을 확인한 뒤에만 보낸다.
// 아래는 종류마다 대표 명령 꼴(시험이 이 목록 전체를 돌려 "확인 없이 엔진에 가는 넣기 명령"이 없음을 본다). 넣기 명령을 더하면 inputKind 와 이 목록을 같이 고친다.
export const INPUT_COMMAND_SAMPLES = [
  ['fill', '#t', 'abc'], ['type', '#t', 'abc'],
  ['find', 'label', 'Name', 'fill', 'abc'], ['find', 'placeholder', 'Name', 'type', 'abc'], ['find', 'role', 'textbox', 'fill', 'abc', '--name', 'Name'],
  ['press', 'a'], ['key', 'a'], ['keydown', 'a'], ['keyup', 'a'],
  ['press', 'ControlOrMeta+a'], ['keydown', 'ControlOrMeta+Shift+a'],
  ['keyboard', 'type', 'abc'], ['keyboard', 'inserttext', 'abc'], ['clipboard', 'paste'],
]
// 글 넣기가 탭 독점을 기다리는 시간. 앞 일(대화 상자를 연 click 등)은 이 대화 상자가 풀려야 끝나므로 오래 기다리면 서로 기다린다: 이 시간 뒤에는 자물쇠 없이 같은 확인(send 안)만 하고 보낸다
const DIALOG_LOCK_WAIT_MS = 800
const DIALOG_CHANGED_TEXT = '글을 넣으려 확인한 대화 상자가 넣기 직전에 바뀌어(다른 상자가 떴거나 닫힘) 글을 넣지 않았습니다. mab dialog status 로 지금 상자를 보고 다시 하세요'
// dialog 가 가로채기를 켜는 데 기다리는 시간. 대화 상자가 뜬 쪽은 켜기 답이 가끔 3초 가까이 안 와(T-05 alert 꼴이 0.5초를 넘음), 짧게 기다려 못 켜면 켜지 않은 채 푼다
const DIALOG_CHOOSER_WAIT_MS = 150
const DIALOG_LOCK_BUSY_MSG = '이 탭에서 다른 명령이 아직 끝나지 않아 대화 상자에 글을 넣지 않았습니다. 글 없이 dialog accept 로 수락하거나 dialog dismiss 로 거절하고, 끝난 뒤 다시 하세요'
const PROMPT_TEXT_STRICT_MSG = '로그인한 탭에서는 대화 상자에 글을 넣지 않습니다. 글 없이 dialog accept 로 수락하거나 dialog dismiss 로 거절하세요'
const PROMPT_TEXT_UNKNOWN_MSG = '이 쪽에 비밀번호 칸이 없다고 확인하지 못해 대화 상자에 글을 넣지 않았습니다. 글 없이 dialog accept 로 수락하거나 dialog dismiss 로 거절하세요'
const FINISH_GRACE_MS = 3_000 // 명령 마감 뒤 답을 가리는 끝맺음에 더 주는 시간(마감 55초 + 이것 < 60초)
// realTabs: 진짜 탭 관리자(앱)와 함께 돌 때만 true(main.mjs 가 createAppHandler 로 넘김). 비밀번호 탐침 함수가 없거나 주입되지 않은 진짜 탭은 로그인한 탭으로 센다(D-18 정의 4, 조정자 조건 1).
// 앱 없이 도는 가짜 탭(잠긴 시험)은 탐침 함수가 없으면 로그인 안 한 탭이다.
// M12-3(G37): 동작 설명(--label). 쪽 DOM·엔진에 가지 않고 앱 창 탭 줄에만 잠깐 보인다.
export const LABEL_CMDS = new Set(['click', 'dblclick', 'hover', 'focus', 'fill', 'type', 'press', 'key', 'select', 'check', 'uncheck', 'drag', 'pick', 'upload'])
export const LABEL_MAX = 80
export const LABEL_USAGE = `--label 은 동작 명령(${[...LABEL_CMDS].join('·')})에만 붙입니다. 쓰는 법: mab --tab <id> click "<선택자>" --label "<짧은 설명>"`
// 사이트 안내 글: 관문 뒤 앞 SITE_CLIP_CHARS 자(한글 3바이트라도 32KB 안), 파일은 앞 1MB 까지만 읽는다.
const SITE_CLIP_CHARS = 10000
const SITE_READ_MAX = 1024 * 1024
export function createHandler({ tabs, engine: rawEngine, settleMs = 120, spaces = new Spaces(tabs), testMode = false, loginKeep = null, realTabs = false, quietMs = QUIET_MS, commandBudgetMs = COMMAND_BUDGET_MS, labelShown = () => null, sitesDir = defaultSitesDir }) {
  let lastLabel = null // 마지막으로 띄우라고 알린 설명(관문 지난 글). 시험 모드 label-state 로만 읽힌다
  // M9-2(D-15 A): 칸 잇기. 모든 엔진 명령이 탭마다 자물쇠를 지나고(칸 옮기기와 섞이지 않게), snapshot 은 칸을 이어 붙이며, 칸 안 ref 는 기억으로 찾아 누른다.
  // 영수증: 일이 있을 때만 붙여 짧게 둔다(새 탭, 대화 상자, 바뀐 주소, 내려받은 파일).
  // M12-2: 탭 수 한도 안내 한 줄 + 닫을 만한 탭(id·제목). 제목은 표만 하고(clipMark) 맨 끝 관문이 가린 뒤 자른다.
  const closeHint = (spaceId) => {
    const list = spaces.closeCandidates(spaceId).slice(-8).map((t) => `${t.id}${t.title ? ` "${clipMark(String(t.title).replace(/["\r\n]+/g, ' '), 40)}"` : ''}`)
    return list.length ? `닫을 만한 탭: ${list.join(', ')} (mab tab close <id>)` : '닫을 탭이 없습니다(사람 탭은 닫지 않음)'
  }
  const limitFail = (spaceId, full, what = '새 탭을 만들') => ({ ok: false, code: 'tab_limit', error: `작업 공간 ${spaceId} 는 탭이 한도 ${full.limit}개에 닿아 ${what} 수 없습니다. ${closeHint(spaceId)}` })
  const receiptOf = async (id, args, urlBefore, noSettle = false) => {
    if (!ACTIONS.has(args[0]) || typeof tabs.takeReceipt !== 'function') return null
    if (args[0] === 'dialog' && args[1] === 'status') return null // 읽기: 답에 이미 대화 상자가 있다(M2-2 확인 nice)
    if (args[0] !== 'dialog' && !noSettle) await sleep(settleMs) // 누른 직후 열리는 새 창 신호를 기다린다
    const { popups = [], downloads = [], popupsBlocked = 0 } = tabs.takeReceipt(id)
    const r = {}
    if (popups.length) r.popups = popups
    if (popupsBlocked > 0) {
      const sp = tabs.get?.(id)?.space
      r.popupsBlocked = `새 창 ${popupsBlocked}개를 막았습니다: 작업 공간 ${sp ?? ''} 탭이 한도 ${spaceMaxTabs()}개에 닿음. ${sp ? closeHint(sp) : ''}`.trim()
    }
    const d = tabs.dialogOf?.(id)
    if (d) r.dialog = shownDialog(d)
    const url = tabs.urlOf?.(id)
    if (url && urlBefore !== undefined && url !== urlBefore && !NAVIGATIONS.has(args[0])) r.url = url
    if (downloads.length) r.downloads = downloads
    return Object.keys(r).length ? r : null
  }

  // 엔진 명령 도중 대화 상자가 뜨면(eval 안의 alert 등) 엔진은 시간 제한까지 답하지 못한다. 그때는 기다리지 않고 돌아온다(영수증에 dialog).
  // 같은 모양으로 기본 인증 요구가 도중에 오면(open 이 기본 인증 쪽으로 가는 경우) 엔진은 사람이 넣을 때까지 못 끝나므로 곧바로 돌아온다(M6-7).
  // 남은 엔진 명령은 뒤에서 끝나게 둔다(답은 버림).
  const runUntilDialog = async (id, run) => {
    if (!tabs.dialogOf && !tabs.basicAuthOf) return run()
    let stop = false
    const job = run().finally(() => (stop = true))
    job.catch(() => {})
    const seen = (async () => {
      while (!stop && !tabs.dialogOf?.(id) && !tabs.basicAuthOf?.(id)) await sleep(50)
      if (stop) return null
      if (tabs.dialogOf?.(id)) {
        const me = cmdAls.getStore()
        if (me?.action) openerByTab.set(id, { cmd: me.n, dialog: tabs.dialogOf(id) }) // 동작 명령이 도는 중 뜬 대화 상자: 그 명령이 연 것으로 본다
        return { success: true, data: { dialogOpened: true } }
      }
      return { success: false, mabCode: 'human_turn', error: '기본 인증을 기다리는 중 — 사람 차례입니다. 사람이 앱 창에서 넣을 때까지 이 탭은 열리지 않습니다. mab --tab ' + id + ' wait-human 으로 기다리세요' }
    })()
    return (await Promise.race([job, seen])) ?? job
  }

  // 이동을 멈추고(webContents.stop) 답에 실을 것을 모은다. committed: 이 명령 뒤 새 문서가 확정됐나(없으면 주소가 달라졌나로).
  // 엔진에서 돌고 있는 앞 이동 명령(M8-2): 탭 id → { t, starts, superseded }
  const navJobs = new Map()
  const isNavigating = (id) => {
    if (typeof tabs.mainNavigatingOf !== 'function') return !!navJobs.get(id) && !navJobs.get(id).superseded
    if (tabs.mainNavigatingOf(id)) return true
    const j = navJobs.get(id)
    return !!j && !j.superseded && tabs.navStartCountOf?.(id) === j.starts && Date.now() - j.t < NAV_GRACE_MS
  }
  // start: 이 요청이 시작될 때 기록(요청마다 따로, M8-8 must 3 — 탭 하나에 하나를 두면 겹친 명령이 덮어쓴다)
  const navCut = (id, limitMs, start = { commits: 0, url: undefined }) => {
    const stopped = !!tabs.stopLoading?.(id)
    const url = tabs.urlOf?.(id) ?? ''
    const committed = typeof tabs.commitCountOf === 'function' ? tabs.commitCountOf(id) > start.commits : start.url !== undefined && url !== start.url
    const sec = limitMs % 1000 === 0 ? `${limitMs / 1000}` : `${(limitMs / 1000).toFixed(1)}`
    const where = committed ? '새 쪽이 이미 열렸으나 다 오지 않아 받은 만큼만 남았습니다' : '새 쪽이 열리기 전이라 앞 쪽 그대로입니다'
    return { committed, stopped, url, message: `${sec}초 안에 이동이 끝나지 않아 멈췄습니다(committed:${committed} stopped:${stopped}) — ${where}. 지금 탭 ${id}: ${url} — 이어서 쓰거나 mab --tab ${id} snapshot -i 로 보세요` }
  }
  // 쪽 코드에 안전 시간을 건다(M8-4): 한도를 넘기면 쪽 코드를 디버거로 끊고, 엔진이 그 탭 데몬 줄을 붙들고 있으면 데몬만 끝낸다(M8-1 길). 탭·다리는 그대로.
  const runWithEvalLimit = async (id, args, run) => {
    const limit = evalLimitMs(args)
    if (limit === null) return run()
    const t0 = Date.now()
    const job = run()
    job.catch(() => {})
    let timer
    const expired = new Promise((r) => (timer = setTimeout(() => r('expired'), limit)))
    const first = await Promise.race([job.then(() => 'done', () => 'done'), expired])
    clearTimeout(timer)
    // 엔진이 먼저 어떤 실패로든 돌아와도(시간 초과·"Resource temporarily unavailable" 같은 다른 오류 포함, 오류 글에 기대지 않는다) 쪽 코드는 아직 돌 수 있다:
    // 성공이 아니면 그 탭 쪽 코드가 돌고 있는지 보고(못 보면 돌고 있다고 본다) 돌고 있으면 같은 끊기 길로 보낸다(M8-8 must 6). 탭 관리가 확인 함수를 못 주면(가짜 탭) 엔진이 시간 초과를 알린 때만.
    let early = false
    if (first === 'done') {
      const res = await job.catch(() => null)
      if (res?.success) return job
      // 10초 넘게 걸려 실패로 돌아온 것도 끝났다고 믿지 않는다(안 풀리는 약속은 쪽 코드가 '돌고' 있지 않아 위 확인만으로는 못 잡는다): 늦게 일어날 수 있다고 알린다
      const slow = Date.now() - t0 >= EVAL_DEFAULT_LIMIT_MS
      if (!res?.timedOut && !slow && !(typeof tabs.scriptRunningOf === 'function' && res !== null && (await tabs.scriptRunningOf(id)) !== false)) return job
      early = true
    }
    const ended = await tabs.terminateScript?.(id)
    const settled = await Promise.race([job.then(() => true, () => true), sleep(NAV_SETTLE_MS).then(() => false)])
    if (!settled || early) await engine.killDaemon?.(id) // 엔진이 이상한 오류로 돌아왔으면 그 탭 데몬 줄도 믿지 않는다(다음 명령이 새로 띄운다)
    const shown = early ? Math.max(1, Math.round((Date.now() - t0) / 100) * 100) : limit
    const sec = shown % 1000 === 0 ? `${shown / 1000}` : `${(shown / 1000).toFixed(1)}`
    return { success: false, data: null, error: '', evalCut: { limit, ended: !!ended, message: `쪽 코드가 ${sec}초 안에 끝나지 않아 끊었습니다. 이미 건 타이머·요청은 늦게 일어날 수 있습니다.` } }
  }
  // 이동 명령에 한도를 건다: 한도(요청이 앱에 닿은 때부터)를 넘기고도 탭이 적재 중이면 이동을 멈추고 기다리지 않고 돌아온다. 남은 엔진 명령은 뒤에서 끝나게 둔다(답은 버림).
  const runWithNavLimit = async (id, endpoint, args, t0, run, start) => {
    const limit = navLimitMs(args)
    if (limit === null || typeof tabs.stopLoading !== 'function') return run()
    const job = run()
    job.catch(() => {})
    let done = false
    let ok = false
    job.then((r) => ((done = true), (ok = !!r?.success)), () => (done = true))
    const deadline = t0 + limit
    const maybe = NAV_MAYBE.has(navVerb(args))
    // 누르기류는 주 문서 이동만 본다(M8-2, M8-1 확인 nice 3): 이미지 같은 부속 적재가 남았다고 이동 중으로 보고 멈추지 않는다. 표지를 못 주는 탭은 옛 적재 신호.
    const busy = () => (maybe && typeof tabs.mainNavigatingOf === 'function' ? tabs.mainNavigatingOf(id) : tabs.isLoading?.(id))
    let watched = false // 누르기류: 엔진이 먼저 돌아와도 눌러서 시작된 이동을 한도까지 지켜봤는가
    const cut = async () => {
      const nav = navCut(id, limit, start)
      // 멈춘 뒤에도 엔진이 "적재 끝" 신호를 기다리며 그 탭 데몬을 붙들고 있으면(본문이 오다 멈춘 꼴) 다음 명령이 줄을 선다.
      // 잠깐 기다려 풀리지 않으면 그 탭 데몬만 끝낸다(탭·다리는 그대로, 다음 명령이 데몬을 새로 띄운다).
      const settled = await Promise.race([job.then(() => true, () => true), sleep(NAV_SETTLE_MS).then(() => false)])
      if (!settled) await engine.killDaemon?.(id)
      return { success: false, data: null, error: '', nav }
    }
    for (;;) {
      const left = deadline - Date.now()
      if (done) {
        // 엔진이 한도 안에 성공으로 돌아왔다. 누르기류는 눌러서 시작된 이동이 한도까지 안 끝나면 멈춘다(M8-1-fix: 클릭 직후 적재가 아직 안 잡히거나, 답 뒤처리가 이동을 기다리다 한도를 넘기던 틈).
        if (!maybe || !ok || tabs.dialogOf?.(id) || tabs.basicAuthOf?.(id)) break
        if (!watched) {
          watched = true
          if (left > 0) await sleep(Math.min(left, NAV_START_MS)) // 눌린 뒤 이동이 시작될 틈
          continue
        }
        if (!busy()) break
        if (left > 0) {
          await sleep(Math.min(left, 50))
          continue
        }
        return cut()
      }
      if (left <= 0) {
        if (tabs.dialogOf?.(id) || tabs.basicAuthOf?.(id)) break // 대화 상자·기본 인증은 runUntilDialog 가 돌려보낸다
        if (busy() ?? NAVIGATIONS.has(args[0])) return cut()
        // 누르기류는 이동이 늦게 시작할 수 있다: 엔진 답이 올 때까지 적재가 시작되는지 계속 본다
        if (maybe) {
          await Promise.race([job.then(() => true, () => true), sleep(50)])
          continue
        }
        break // 그 밖은 적재 중이 아니면 끊지 않고 엔진 답을 기다린다
      }
      await Promise.race([job.then(() => true, () => true), sleep(Math.min(left, 50))])
    }
    const r = await job
    // 엔진이 자기 기본 한도(25초)로 먼저 "적재 대기 시간 초과" 를 내고 끝났는데 탭은 아직 적재 중이면: 이동을 멈추고 앱의 멈춘 이동 답으로 바꾼다
    const engineLimit = !r.success && NAVIGATIONS.has(args[0]) && !r.timedOut ? /Timed out after (\d+)ms/.exec(String(r.error ?? '')) : null
    if (engineLimit && !tabs.dialogOf?.(id) && !tabs.basicAuthOf?.(id) && tabs.isLoading?.(id)) return { success: false, data: null, error: '', nav: navCut(id, Number(engineLimit[1]), start) }
    return r
  }

  // 나가기 전 확인에 막힌 이동을 곧바로 알아챈다(M8-5-fix): 엔진 명령 도중 그 탭의 will-prevent-unload 셈이 늘면 엔진 답(reload 는 적재를 10초 기다리고, back·forward 는 성공 답)을 기다리지 않고 돌아온다.
  // 남은 엔진 명령은 그 탭 데몬 줄을 붙들 수 있어 잠깐 기다려 끝나지 않으면 그 탭 데몬만 끝낸다(M8-1 길). 엔진이 먼저 성공으로 돌아와도 새 문서가 확정되지 않았고 셈이 늘었으면 막힘으로 본다.
  const runWithLeaveWatch = async (id, args, leave0, commit0, run) => {
    if (typeof tabs.leaveBlockCountOf !== 'function' || !NAVIGATIONS.has(args[0]) || args[0] === 'pushstate') return run()
    const job = run()
    job.catch(() => {})
    let done = false
    job.then(() => (done = true), () => (done = true))
    const blocked = () => tabs.leaveBlockCountOf(id) > leave0 && (tabs.commitCountOf?.(id) ?? commit0) === commit0
    while (!done && !blocked()) await Promise.race([job.then(() => true, () => true), sleep(50)])
    if (done && !blocked()) return job
    if (!done) {
      const settled = await Promise.race([job.then(() => true, () => true), sleep(NAV_SETTLE_MS).then(() => false)])
      if (!settled) await engine.killDaemon?.(id)
      return { success: false, data: null, error: '' }
    }
    const r = await job.catch(() => null)
    return r?.success ? { success: false, data: null, error: '' } : (r ?? { success: false, data: null, error: '' })
  }

  // 이동이 끝나기를 한도(요청이 앱에 닿은 때부터)까지 기다린다. 못 끝나면 엔진에 보내지 않는 `navigating` 답을, 끝났거나 기다릴 까닭이 없으면 null.
  const waitNavigation = async (id, endpoint, args, t0) => {
    const limit = navWaitMs(args)
    while (isNavigating(id) && Date.now() < t0 + limit && !tabs.dialogOf?.(id) && !tabs.basicAuthOf?.(id)) await sleep(50)
    if (!isNavigating(id) || tabs.dialogOf?.(id) || tabs.basicAuthOf?.(id)) return null
    const url = tabs.urlOf?.(id) ?? ''
    const gated = (v) => gate(v, { id, endpoint, secrets: tabs.lastSecretsOf?.(id) ?? [], fresh: true })
    return { ok: false, code: 'navigating', error: await gated(`이 탭은 아직 이동 중입니다(지금 주소 ${url}). mab --tab ${id} wait --load 로 더 기다리거나 reload·open 으로 다시 불러오세요.`), url: await gated(url), tab: id }
  }
  // 세대를 읽는 자리는 이 함수 하나(M10-1-gen, 판정 B): 본 문서 세대(주 프레임 이동·새 문서·렌더러 죽음만). 없는 가짜 탭은 지금 세대로 엄하게 견준다.
  // 견주는 세대는 본 문서 세대(거절의 근거). 칸 적재까지 센 세대(any)는 "비밀번호 칸이 새로 생겼나 다시 살필" 계기로만 쓰고 그것만으로 거절하지 않는다.
  const docGen = (id, any = false) => (!any && typeof tabs.mainDocGenOf === 'function' ? tabs.mainDocGenOf(id) : tabs.docGenOf?.(id))
  // 문서 세대가 바뀐 뒤 다시 보기(M8-2·M8-3): 새 문서가 로그인한 탭·사람 차례가 됐거나 보이는 비밀번호 칸이 새로 생겼으면 true(로그인한 탭 표지도 세운다). 바뀐 것이 없으면 false.
  // 탐침 전에 세대를 떠 두고 탐침 뒤 세대가 다르면 다시 보지 않고 곧바로 true(doc_changed 로 닫음, M8-8 must 2): 다시 보기 고리를 만들지 않는다.
  const changedAfterGen = async (id, human0) => {
    const g = docGen(id)
    if (tabs.strictOf?.(id) || localStrict.has(id)) return true
    const h = tabs.humanTurnOf?.(id)
    if (h && h.reason !== 'handoff' && !human0) return true
    if (typeof tabs.passwordInfo === 'function') {
      const again = await tabs.passwordInfo(id)
      if (!again) return true
      if (again.count > 0) {
        noteStrict(id, 'password')
        return true
      }
      if (docGen(id) !== g) return true
      if (tabs.strictOf?.(id) || localStrict.has(id)) return true
    }
    return false
  }
  const DOC_CHANGED_TEXT = '명령을 확인하는 사이 쪽(문서)이나 로그인 상태가 바뀌어 보내지 않았습니다. 같은 명령을 다시 하세요'
  const docChanged = (id) => ({ ok: false, code: 'doc_changed', error: '명령을 확인하는 사이 쪽(문서)이나 로그인 상태가 바뀌어 보내지 않았습니다. 같은 명령을 다시 하세요', tab: id })
  // frame 전환 뒤(M8-3): 엔진은 고른 프레임 안에서 찾으므로 앱이 주 문서만 보고 없다고 하면 안 된다. 그 탭은 `frame main` 까지 엔진에 맡긴다.
  const framed = new Set()
  // 조용하면 일찍 끊기: 끊으면 엔진에 보내지 않는 실패 답을, 보내도 되면 null. 대상이 아니거나 앱이 못 푸는 선택자·못 읽는 탭은 null(엔진에 맡김).
  const quietGuard = async (id, endpoint, args, view, t0, turn0, st, strict) => {
    const sel = typeof tabs.elementProbe === 'function' && !framed.has(id) ? quietTarget(args, view) : null
    if (!sel) return null
    // 로그인한 탭에서 value 속성으로 칸을 고르는 선택자는 있음·없음이 숨은 칸의 값을 알려 준다(M7-13 must 2): 앱이 먼저 답하지 않고 엔진 길(위 거절)에 맡긴다
    if (strict && VALUE_ATTR_SELECTOR.test(sel)) return null
    const gated = (v) => gate(v, { id, endpoint, secrets: tabs.lastSecretsOf?.(id) ?? [], fresh: true })
    for (let first = true; ; first = false) {
      const genBefore = docGen(id) // 탐침 전에 세대를 떠 둔다(M8-8 must 2)
      const p = await tabs.elementProbe(id, sel, { begin: first })
      if (!tabs.get(id)) return { ok: false, code: 'no_tab', error: `탭 ${id} 가 닫혔습니다`, tab: id } // 기다리는 사이 닫힘: 엔진에 보내지 않는다
      // 탐침이 도는 사이 문서가 바뀌었으면(탐침 결과가 어느 문서 것인지 모른다) 다시 보지 않고 곧바로 닫는다
      if (docGen(id) !== genBefore) return docChanged(id)
      // 기다리는 동안과 요소가 보인 뒤 엔진 직전에 사람 차례를 다시 본다: 명령이 온 뒤 새로 생긴 차례(handoff 포함)면 엔진에 보내지 않는다(M8-8 must 1)
      const turn = tabs.humanTurnOf?.(id)
      // 기다리는 사이 로그인 꼴(비밀번호 칸 생김·401)로 새로 열린 차례는 쪽·로그인 상태가 바뀐 것이므로 doc_changed 로 답한다(M8-3 이래의 코드, 칸 적재가 세대를 올리지 않게 된 뒤에도 같다). 손으로 넘긴 차례(handoff)는 human_turn.
      if (turn && !turn0) return turn.reason === 'handoff' ? { ok: false, code: 'human_turn', error: humanTurnMessage(id, turn.reason), tab: id } : docChanged(id)
      if (!p || p.count === null) return null // 못 읽음·CSS 선택자 아님 → 엔진에 맡긴다
      if (p.count > 0) {
        if (docGen(id, true) !== st.any) st.waited = true // 요소가 보였는데 기준 세대와 다르다(칸 적재 포함): 엔진 직전에 한 번 더 본다
        return null // 요소 있음 → 엔진에 맡긴다
      }
      if (tabs.dialogOf?.(id) || tabs.basicAuthOf?.(id)) return null // 대화 상자·기본 인증은 엔진 길의 runUntilDialog 가 맡는다
      // 기다리는 사이 문서 세대가 올랐다(하위 프레임 적재 등): 바뀐 것이 없으면 새 세대로 기준을 옮겨 계속 기다린다. 세대가 바뀔 때만 다시 본다.
      if (docGen(id, true) !== st.any) {
        if (strict || (await changedAfterGen(id, st.human0))) return docChanged(id)
        st.gen = docGen(id)
        st.any = docGen(id, true)
        st.moved = true // 세대가 바뀐 적 있다: 엔진에 보내기 직전에 한 번 더 본다(바뀐 직후엔 칸이 아직 안 그려졌을 수 있다)
        if (!tabs.get(id)) return { ok: false, code: 'no_tab', error: `탭 ${id} 가 닫혔습니다`, tab: id }
      }
      if (p.quietMs >= quietMs) {
        const sec = quietMs % 1000 === 0 ? `${quietMs / 1000}` : `${(quietMs / 1000).toFixed(1)}`
        return { ok: false, code: 'not_found_quiet', error: await gated(`요소 ${sel} 가 없고 쪽이 ${sec}초 동안 조용했습니다(요청·화면 변화 없음). mab --tab ${id} snapshot 으로 지금 쪽을 보세요.`), tab: id }
      }
      if (Date.now() - t0 >= QUIET_CAP_MS) return { ok: false, code: 'not_found', error: await gated(`요소 ${sel} 가 ${QUIET_CAP_MS / 1000}초 안에 생기지 않았습니다(쪽은 계속 바쁨). mab --tab ${id} snapshot 으로 지금 쪽을 보세요.`), tab: id }
      st.waited = true
      await sleep(QUIET_POLL_MS)
    }
  }
  // 여러 개 걸림(M10-5, G15): 동작 하나가 CSS 선택자 하나에 요소 여럿이 걸리면 엔진에 보내지 않고(첫 일치를 말없이 누르지 않게) 곧바로 거절한다.
  // 개수·후보는 탭 디버거 쪽 읽기(엔진 물음 0번, 쪽 DOM 불변)로 한 번 읽고, 글은 마지막 출력 관문을 지난다. --timeout 을 줘도 곧바로 거절한다(기다린다고 하나가 되지 않는다).
  // M11-3(G9): 쪽의 input 을 열 수 있는 에이전트 명령은 도는 동안 파일 고르기를 가로챈다. 줄 파일이 없는데 고르기 창이 열리려 하면 창은 뜨지 않고(가로챈 채 취소) 바른 꼴 오류로 답한다.
  // 사람이 앱 창에서 직접 누르는 것은 명령 밖이라 그대로 운영체제 창이 뜬다. 파일을 넣는 길은 pick 하나.
  const withChooser = async (id, view, fn) => {
    if (CHOOSER_SKIP.has(view[0]) || typeof tabs.chooserBegin !== 'function') return fn()
    let tok = null
    // M11-7(9): 대화 상자를 연 명령이 이어 둔 가로채기가 있으면 dialog 명령이 넘겨받는다(대화 상자가 뜬 쪽은 렌더러가 멈춰 있어 새 켜기 답이 3초 가까이 안 온다)
    if (view[0] === 'dialog' && typeof tabs.chooserAdopt === 'function') tok = tabs.chooserAdopt(id)
    if (!tok) {
      try { tok = await tabs.chooserBegin(id, view[0] === 'dialog' ? { timeoutMs: DIALOG_CHOOSER_WAIT_MS } : undefined) } catch {
        // 명령 밖(쪽 타이머)에서 뜬 대화 상자라 이어 둔 것이 없을 때만 여기로 온다. dialog 는 멈춘 쪽을 푸는 길이라 가로채기를 못 켜도 막지 않는다(못 켜면 재개 뒤 쪽이 연 고르기에 운영체제 창이 뜰 수 있는 알려진 한계)
        if (view[0] === 'dialog') return fn()
        return { success: false, data: null, mabCode: 'chooser_unavailable', error: `탭 ${id} 에서 파일 고르기를 가로챌 수 없어 명령을 보내지 않았습니다. 잠시 뒤 다시 하세요` }
      }
    }
    let r
    let opened = []
    try { r = await fn() } finally {
      // 이 명령이 대화 상자를 열었으면(지금 그 탭에 대화 상자가 떠 있으면) 끄지 않고 이어 둔다. dialog 는 쪽이 재개 뒤 곧 이동할 수 있어 끄기를 미루지 않는다(켠 채 이동하면 이동 뒤 읽기가 멈추던 일, T-05 alert 꼴).
      if (view[0] !== 'dialog' && tabs.dialogOf?.(id) && typeof tabs.chooserHold === 'function') opened = await tabs.chooserHold(id, tok)
      else opened = await tabs.chooserEnd(id, tok, view[0] === 'dialog' ? 0 : undefined)
    }
    if (opened.length) return { success: false, data: null, mabCode: 'no_file', error: `누른 곳이 파일 고르기 창을 열려 했지만 줄 파일이 없어 창을 띄우지 않고 취소했습니다. 파일을 넣으려면 ${USE_PICK} (input[type=file] 자체에는 upload)` }
    return r
  }
  const MULTI_ACTIONS = new Set(['click', 'dblclick', 'hover', 'focus', 'check', 'uncheck', 'fill', 'type', 'select'])
  // find role|text|label|placeholder|alt|title|testid <값> <동작>: 엔진은 여러 개가 걸려도 첫 일치를 말없이 누른다. text=·loc=role: 은 앞에서 이 꼴로 바뀌어 여기로 온다(M10-5-fix).
  const FIND_KINDS = new Set(['role', 'text', 'label', 'placeholder', 'alt', 'title', 'testid'])
  const FIND_MULTI_ACTIONS = new Set(['click', 'fill', 'check', 'hover'])
  const findSpec = (view) => {
    const kind = view[1]
    if (view[0] !== 'find' || !FIND_KINDS.has(kind) || typeof view[2] !== 'string') return null
    const rest = view.slice(3)
    const flagAt = rest.findIndex((x) => x.startsWith('-'))
    const act = (flagAt < 0 ? rest : rest.slice(0, flagAt))[0] ?? 'click'
    if (!FIND_MULTI_ACTIONS.has(act)) return null
    const ni = view.indexOf('--name')
    const name = ni >= 0 ? view[ni + 1] : undefined
    return { kind, value: view[2], act, name, exact: view.includes('--exact') }
  }
  const findGuard = async (id, endpoint, view, strict) => {
    const f = findSpec(view)
    if (!f) return null
    let c = null
    const at = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    if (f.kind === 'text' || f.kind === 'label' || f.kind === 'role') {
      if (typeof tabs.semanticCandidatesOf !== 'function') return null
      const spec = f.kind === 'role' ? { kind: 'role', role: f.value, value: f.name ?? '', hasName: f.name !== undefined, exact: f.exact } : { kind: f.kind, value: f.value, exact: f.exact }
      c = await tabs.semanticCandidatesOf(id, spec)
      if (!c || c.vis <= 1) return null
    } else {
      if (typeof tabs.candidatesOf !== 'function') return null
      const v = at(f.value)
      const op = f.kind === 'testid' || f.exact ? '=' : '*='
      const sel = f.kind === 'testid' ? `[data-testid="${v}"]` : f.kind === 'title' ? `[title${op}"${v}"]` : f.kind === 'alt' ? `img[alt${op}"${v}"], [alt${op}"${v}"]` : `input[placeholder${op}"${v}"], textarea[placeholder${op}"${v}"]`
      c = await tabs.candidatesOf(id, sel)
      if (!c || c.total <= 1) return null
    }
    const items = c.items.map((it) => `<${it.tag}>${it.vis ? '' : ' (숨김)'}`)
    const shown = f.kind === 'role' ? `role ${clipMark(f.value, 40)}${f.name !== undefined ? ` 이름 "${clipMark(f.name, 60)}"` : ''}` : `${f.kind} "${clipMark(f.value, 80)}"`
    const error = `find ${shown} 가 ${f.kind === 'text' || f.kind === 'role' || f.kind === 'label' ? c.vis : c.total}개에 걸려 아무것도 하지 않았습니다(엔진은 여러 개 중 첫째를 말없이 고릅니다). 후보: ${items.join(' · ')}${c.items.length < (c.vis ?? c.total) ? ` … 외 ${(c.vis ?? c.total) - c.items.length}개` : ''}. 고치려면 mab --tab ${id} snapshot 의 @ref 를 쓰거나, 더 좁은 CSS 선택자를 쓰거나, "선택자 >> nth=N"(N 은 0부터 셈)으로 몇째인지 고르세요`
    return { ok: false, code: 'ambiguous', error: await gate(error, { id, endpoint, secrets: tabs.lastSecretsOf?.(id) ?? [], fresh: true }), tab: id }
  }
  // 칸을 고른 상태(frame)의 여러 개 걸림(M10-7 must 4): candidatesOf 는 주 문서뿐이라 칸 문서는 tabs.frameCountOf 로 센다.
  // 둘 이상이면 거절, 셀 수 없으면(진짜 앱에서) 누르지 않고 거절한다. 후보 글은 칸 안이라 싣지 않는다.
  const frameMultiGuard = async (id, endpoint, view, strict) => {
    const sel = view[1]
    if (typeof sel !== 'string' || sel === '' || sel.startsWith('-') || sel.startsWith('@') || /^e\d+$/.test(sel) || sel.includes(' >> ')) return null
    if (strict && VALUE_ATTR_SELECTOR.test(sel)) return null
    // 엔진의 get count 는 고른 칸을 따르지 않고 주 문서를 센다: 앱이 탭 디버거로 그 칸 문서를 직접 센다(칸을 ref 로 고른 경우만 어느 칸인지 안다)
    let n = null
    const ent = frameLink.ctxEntOf(id)
    if (ent && typeof tabs.frameCountOf === 'function') {
      try {
        const c = await tabs.frameCountOf(id, ent, sel)
        if (c && c.css === false) return null // CSS 선택자가 아님: 엔진이 풀게 둔다(주 문서 길과 같다)
        if (Number.isInteger(c)) n = c
      } catch {}
    }
    if (n === null) {
      if (!realTabs) return null // 앱 없는 옛 가짜 탭(잠긴 시험)은 센 값을 못 준다
      return { ok: false, code: 'ambiguous', error: await gate(`칸 안에서 선택자 ${clipMark(sel, 120)} 가 몇 개에 걸리는지 셀 수 없어(칸을 frame @eN 으로 고르지 않았거나 칸을 읽지 못함) 아무것도 하지 않았습니다. mab --tab ${id} frame main 뒤 snapshot 으로 칸 머리 줄의 @eN 을 frame 으로 고르거나, snapshot 의 @ref 를 쓰세요`, { id, endpoint, secrets: tabs.lastSecretsOf?.(id) ?? [], fresh: true }), tab: id }
    }
    if (n <= 1) return null
    const error = `칸 안에서 선택자 ${clipMark(sel, 120)} 가 ${n}개에 걸려 아무것도 하지 않았습니다(후보 글은 칸 안이라 보여 주지 못합니다). 고치려면 mab --tab ${id} snapshot 의 @ref 를 쓰거나, 더 좁은 선택자를 쓰거나, "${clipMark(sel, 80)} >> nth=N"(N 은 0부터 셈)으로 몇째인지 고르세요`
    return { ok: false, code: 'ambiguous', error: await gate(error, { id, endpoint, secrets: tabs.lastSecretsOf?.(id) ?? [], fresh: true }), tab: id }
  }
  // M11-2(G25): select 풀이. --index N 은 앱이 select 의 option 목록(탭 디버거 격리 세계, 읽기만)을 읽어 N 번째의 값으로 엔진 select 를 부른다.
  // 값·글로 고르는데 어느 항목에도 안 맞으면(목록을 다 읽을 수 있을 때만) 엔진에 보내지 않고 항목 목록과 다시 칠 꼴을 오류로 준다. 항목 글·값은 관문을 지난다.
  // 돌려줌: null(그대로 진행) | { args }(바뀐 엔진 인자) | { stop }(답)
  const selectStep = async (id, endpoint, args, view, strict, o) => {
    const idx = parseSelectIndex(view)
    const badIdx = () => ({ stop: { ok: false, code: 'usage', error: `select 의 --index 는 0 이상의 정수 하나이고 선택자도 필요합니다. ${SELECT_USE(id)}`, tab: id } })
    if (idx === null && (strict || typeof tabs.selectOptionsOf !== 'function')) return null
    if (idx?.error || (idx && idx.positional.length !== 1)) return badIdx()
    const gateText = (t) => gate(t, { id, endpoint, secrets: tabs.lastSecretsOf?.(id) ?? [], fresh: true })
    const fail = async (code, error) => ({ stop: { ok: false, code, error: await gateText(error), tab: id } })
    const given = idx ? idx.positional[0] : view[1]
    if (typeof given !== 'string' || given === '' || given.startsWith('-')) return idx ? badIdx() : null
    if (framed.has(id) || args.includes('--frame')) return idx ? fail('usage', `칸 안의 select 는 --index 로 고르지 못합니다. 값이나 보이는 글로 고르세요. ${SELECT_USE(id)}`) : null
    if (typeof tabs.selectOptionsOf !== 'function') return idx ? fail('unsupported', 'select --index 를 지원하지 않는 탭입니다') : null
    // 선택자 → CSS: @ref 는 엔진에 id 를 물어 [id=…] 로(없으면 name 으로). 읽기만 한다.
    let css = given
    if (given.startsWith('@') || /^e\d+$/.test(given)) {
      css = null
      for (const attr of ['id', 'name']) {
        let ra
        try { ra = await frameLink.run(id, endpoint, ['get', 'attr', given, attr], { cwd: o.cwd, deadline: o.deadline, user: view, helper: false, gctx: o.gctx }) } catch { ra = null }
        const v = ra?.success ? String(ra.data?.value ?? ra.data?.result ?? '') : ''
        if (v) { css = attr === 'id' ? `[id=${JSON.stringify(v)}]` : `select[name=${JSON.stringify(v)}]`; break }
      }
      if (!css) return idx ? fail('usage', `@ref 로 고른 select 에 id·name 이 없어 --index 로 읽지 못합니다. CSS 선택자(예: "select#x")로 쓰세요. ${SELECT_USE(id)}`) : null
    }
    const want = idx ? Math.max(SELECT_LIST_SHOW, idx.index + 1) : 5000 // M11-7 must 10: 값·글 고르기도 5000개까지 읽어 없는 값을 엔진 전에 알아본다(그 위는 엔진에 맡김)
    const rd = await tabs.selectOptionsOf(id, css, { limit: Math.min(want, 5000), at: idx ? idx.index : null })
    const rawVals = idx ? [] : ownOptsOut(view).out.slice(2)
    if (!rd || rd.notSelect || rd.n !== 1) {
      if (!idx) return null // 읽지 못하면 엔진에 맡긴다
      if (rd && rd.n > 1) return fail('ambiguous', `선택자 ${clipMark(given, 120)} 가 ${rd.n}개에 걸려 아무것도 고르지 않았습니다. 더 좁은 선택자나 snapshot 의 @ref 를 쓰세요`)
      return fail('not_found', rd?.notSelect ? `선택자 ${clipMark(given, 120)} 는 select 요소가 아니라 --index 로 고르지 못합니다` : `선택자 ${clipMark(given, 120)} 의 select 를 찾지 못했거나 읽지 못했습니다. snapshot 으로 확인하세요`)
    }
    const items = rd.items ?? []
    const list = () => {
      const shown = items.slice(0, SELECT_LIST_SHOW).map((it) => `[${it.i}] ${it.value === '' ? '(값 없음)' : `값 ${oneLineClip(it.value, 80)}`} "${oneLineClip(it.text, 80)}"${it.disabled ? ' (고를 수 없음)' : ''}`)
      return `항목 ${rd.total}개: ${shown.join(' · ')}${rd.total > shown.length ? ` … 더 있음(외 ${rd.total - shown.length}개)` : ''}. 다시: mab --tab ${id} select ${clipMark(given, 80)} "<값 또는 글>" 또는 --index <0~${Math.max(0, rd.total - 1)}>`
    }
    if (idx) {
      if (idx.index >= rd.total) return fail('no_option', `순번 ${idx.index} 의 항목이 없어 아무것도 고르지 않았습니다. ${list()}`)
      const it = items[idx.index] ?? (rd.at && rd.at.i === idx.index ? rd.at : null)
      if (!it) return fail('unreadable', `순번 ${idx.index} 의 항목을 읽지 못해 아무것도 고르지 않았습니다. ${list()}`)
      if (it.disabled) return fail('no_option', `순번 ${idx.index} 의 항목은 고를 수 없음(disabled)이라 아무것도 고르지 않았습니다. ${list()}`)
      const dup = rd.at && rd.at.i === idx.index ? rd.at.dup : 1 // 그 순번을 직접 읽은 실제 탭 답에만 겹침 수가 있다
      if (dup > 1) return fail('select_mismatch', `순번 ${idx.index} 의 값이 같은 항목이 ${dup}개라 엔진이 다른 항목을 고를 수 있어 아무것도 고르지 않았습니다. 값이 다른 항목이나 보이는 글로 고르세요. ${list()}`)
      const val = it.value !== '' ? it.value : it.text
      const rest = []
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '--index') { i++; continue }
        if (String(args[i]).startsWith('--index=')) continue
        rest.push(args[i])
      }
      const at = rest.indexOf(given, 1)
      return { args: [...rest.slice(0, at + 1), val, ...rest.slice(at + 1)], verify: rd.multiple ? null : { css, index: idx.index } }
    }
    if (rd.total > items.length || rawVals.length === 0) return null
    const miss = rawVals.find((v) => !items.some((it) => it.value === v || it.text === v || it.text.trim() === String(v).trim()))
    if (miss === undefined) return null
    return fail('no_option', `select ${clipMark(given, 80)} 에 "${clipMark(String(miss), 80)}" 에 맞는 값이나 글이 없어 아무것도 고르지 않았습니다. ${list()}`)
  }
  const multiGuard = async (id, endpoint, args, view, strict) => {
    if (view[0] === 'find' && !framed.has(id) && !args.includes('--frame')) return findGuard(id, endpoint, view, strict)
    if (framed.has(id) && !args.includes('--frame') && MULTI_ACTIONS.has(view[0])) return frameMultiGuard(id, endpoint, view, strict)
    if (typeof tabs.candidatesOf !== 'function' || framed.has(id) || args.includes('--frame') || !MULTI_ACTIONS.has(view[0])) return null
    const sel = view[1]
    if (typeof sel !== 'string' || sel === '' || sel.startsWith('-') || sel.startsWith('@') || /^e\d+$/.test(sel) || sel.includes(' >> ')) return null
    if (strict && VALUE_ATTR_SELECTOR.test(sel)) return null
    const c = await tabs.candidatesOf(id, sel)
    if (!c || c.total <= 1) return null
    const items = c.items.map((it) => (it.vis ? `${it.n != null ? `[nth=${it.n}] ` : ''}<${it.tag}>${it.text ? ` "${clipMark(it.text, 80)}"` : ''}` : `${it.n != null ? `[nth=${it.n}] ` : ''}<${it.tag}> (숨김)`))
    const error = `선택자 ${clipMark(sel, 120)} 가 ${c.total}개에 걸려(보이는 것 ${c.vis}개·숨은 것 ${c.total - c.vis}개) 아무것도 하지 않았습니다. 후보: ${items.join(' · ')}${c.total > items.length ? ` … 외 ${c.total - items.length}개` : ''}. 고치려면 mab --tab ${id} snapshot 의 @ref 를 쓰거나, 더 좁은 선택자를 쓰거나, "${clipMark(sel, 80)} >> nth=N"(N 은 0부터 셈)으로 몇째인지 고르세요`
    return { ok: false, code: 'ambiguous', error: await gate(error, { id, endpoint, secrets: tabs.lastSecretsOf?.(id) ?? [], fresh: true }), tab: id }
  }
  // 엉뚱한 칸 채우기(M10-5): 엔진 find 의 fill 은 찾은 요소가 채울 수 없으면 초점 있는 다른 칸을 채우고도 성공이라 답한다. 동작 뒤 찾은 칸에 들어갔는지 읽어 아니면 오류 글을, 맞으면 null.
  // 글에는 칸의 값·넣은 글자를 쓰지 않는다(태그·id·name 만).
  const wrongFillMessage = async (id, view) => {
    if (typeof tabs.fillCheckOf !== 'function' || view[0] !== 'find') return null
    const at = view.findIndex((x, i) => i >= 2 && (x === 'fill' || x === 'type'))
    if (at < 0) return null
    const text = view.slice(at + 1).find((x) => !x.startsWith('-')) ?? ''
    const fc = await tabs.fillCheckOf(id, text).catch(() => null)
    if (!fc?.known || fc.ok) return null
    const tail = '성공이 아닙니다. 칸 안 글자를 확인해 고친 뒤, snapshot 의 @ref 나 CSS 선택자로 fill 하세요'
    if (fc.kind === 'wrong') return `find 가 찾은 칸(${fc.target})은 채울 수 없는 칸이라 글자가 들어가지 않고, 엉뚱한 칸(${fc.field})에 들어갔습니다. ${tail}`
    if (fc.kind === 'hidden') return `find 가 찾은 칸(${fc.target})은 화면에 보이지 않는 칸입니다. 보이는 칸에 채우지 못했고 숨은 칸에 들어갔습니다. ${tail}`
    return `find 가 찾은 칸(${fc.target})은 글자를 넣을 수 없는 칸이라 어느 칸에도 제대로 들어가지 않았습니다. ${tail}`
  }
  const tabOrError = (id) => {
    const tab = id && tabs.get(id)
    return tab ? null : { ok: false, code: 'no_tab', error: `탭 ${id} 가 없습니다 (${NO_TAB_HINT})` }
  }
  // 비밀번호 칸 거절: 엔진에 닿기 전에 본다. 이 탭에 비밀번호 칸이 없으면 아무것도 막지 않는다.
  // 선택자가 가리키는 칸은 엔진에 속성 type 을 물어 안다(엔진이 풀어 읽는 방식 그대로: CSS·@ref·xpath).
  const isPasswordTarget = async (id, endpoint, sel) => {
    // 조회가 예외·null·실패 답이면 비밀번호 칸이 아니라고 확인하지 못한 것: 일반 칸으로 넘기지 않고 true(거절)로 닫는다(M7-15 must 1).
    // 이 함수는 이 탭에 비밀번호 칸이 있을 때만 불린다.
    let r
    try {
      r = await engine.run(id, endpoint, ['get', 'attr', sel, 'type'])
    } catch {
      return true
    }
    if (!r?.success) return true
    return /password/i.test(JSON.stringify(r.data ?? ''))
  }
  // M9-2(D-15 A): 칸 잇기. 모든 엔진 명령이 탭마다 자물쇠를 지나고(칸 옮기기와 섞이지 않게), snapshot 은 칸을 이어 붙이며, 칸 안 ref 는 기억으로 찾아 누른다.
  // 앞 확인 때의 엔진 물음(get attr @ref …)도 같은 길이라 칸 안 ref 를 알아본다.
  const frameLink = createFrameLink({ engine: rawEngine, tabs, inputKind: (a) => inputKind(engineView(a)), targetOf: (a) => engineView(a)[1], clip: clipMark, messages: { unconfirmed: INPUT_UNCONFIRMED_MSG, secretInput: SECRET_INPUT_MSG, findFill: FIND_FILL_REFUSED_MSG }, gateFor: (id, user, helper, gctx) => recheckFrameSend(id, user, helper, gctx) })
  // M11-7 더 2(조정자 판정): 탭 자물쇠를 쥔 엔진 일과 "대화 상자를 연 명령"을 센다. 글 넣기가 독점을 못 잡았을 때 자물쇠 없이 넣는 길은
  // 그 prompt 가 지금 떠 있고 자물쇠를 쥔 일이 모두 그 prompt 를 연 명령의 것일 때만 연다(쪽 타이머로 뜬 prompt·남의 일이 쥔 자물쇠는 거절).
  const cmdAls = new AsyncLocalStorage()
  let cmdSeq = 0
  const jobsByTab = new Map()
  const openerByTab = new Map() // 탭 → { cmd, dialog(그때 떠 있던 대화 상자 객체) }
  const trackJobs = (fn) => (id, ...rest) => {
    const job = { cmd: cmdAls.getStore()?.n ?? 0 }
    let set = jobsByTab.get(id)
    if (!set) jobsByTab.set(id, (set = new Set()))
    set.add(job)
    const p = fn(id, ...rest)
    Promise.resolve(p).then(() => set.delete(job), () => set.delete(job))
    return p
  }
  frameLink.run = trackJobs(frameLink.run)
  frameLink.engine.run = frameLink.run
  const engine = frameLink.engine
  const mayInputWithoutLock = (id) => {
    const op = openerByTab.get(id)
    const cur = tabs.dialogOf?.(id)
    const holders = [...(jobsByTab.get(id) ?? [])]
    return !!op && !!cur && cur === op.dialog && cur.type === 'prompt' && holders.length > 0 && holders.every((j) => j.cmd === op.cmd)
  }
  // 칸 안 ref 를 누르러 칸을 도는 동안 사람 차례·대화 상자가 생겼는지: 엔진 바로 앞에서 한 번 더 본다(M8-8 과 같은 약속)
  // D-19 가(엔진 직전 한 자리): 사람 차례·대화 상자에 더해, 로그인 안 한 탭에서만 되는 명령(gctx.guarded)은 문서 세대와 엄격 표지도 다시 본다(D-18). 엄격 감지 함수는 부르기만 한다.
  const recheckFrameSend = (id, v, helper, gctx) => {
    // M12-8 must 4: 상주 실행(bind)의 묶기·엄격 검사와 --label 의 엄격 거절도 엔진 직전 이 한 자리에서 다시 본다(자물쇠를 기다리는 사이 바뀐 탭)
    if (gctx?.bind !== undefined) {
      const bt = tabs.get?.(id)
      if (bt && bt.space !== gctx.bind) return { code: 'bind_outside', error: `탭 ${id} 는 묶인 작업 공간(${gctx.bind}) 밖입니다` }
      if (tabs.strictOf?.(id) || localStrict.has(id)) return { code: 'strict_tab', error: `탭 ${id} 는 로그인한 탭이라 상주 실행이 더 닿지 못합니다. 상주 실행을 끄고(mab js --stop <이름>) 사람 차례로 두세요` }
    }
    if (gctx?.label && (tabs.strictOf?.(id) || localStrict.has(id))) return { code: 'strict_tab', error: `탭 ${id} 는 로그인한 탭이라 --label 이 붙은 동작을 보내지 않았습니다` }
    if (gctx?.guarded && !gctx.strict && ((docGen(id) !== gctx.gen) || tabs.strictOf?.(id) || localStrict.has(id))) return { code: 'doc_changed', error: DOC_CHANGED_TEXT }
    if (!helper && tabs.humanTurnOf?.(id) && !HUMAN_TURN_OK.has(v[0])) return { code: 'human_turn', error: humanTurnMessage(id, tabs.humanTurnOf?.(id)?.reason) }
    const d = v[0] === 'dialog' ? null : tabs.dialogOf?.(id) // dialog 명령은 대화 상자를 풀러 가는 길이라 막지 않는다
    if (d) return { code: 'dialog_open', error: dialogMessage(id, d) }
    return null
  }
  // 작업 공간의 온전한 이름(spaces 가 만들 때 40자로 잘라 label 에 조각이 박히므로, 머리말은 온전한 이름을 관문에 보여 가린 뒤 40자로 자른다, M10-7 must 6)
  const spaceFull = new Map()
  // 머리말 한 줄: 탭 id · 작업 공간(id "이름") · 같은 작업 공간의 탭 수(작업 공간이 없으면 열린 탭 전체 수)
  const snapshotHeader = (id) => {
    const all = tabs.list?.() ?? []
    const me = all.find((t) => t.id === id)
    const sp = me?.space
    const n = sp ? all.filter((t) => t.space === sp).length : all.length
    const space = sp ? `${sp}${me.owner ? ` "${clipMark(String(spaceFull.get(sp) ?? me.owner).replace(/["\r\n]+/g, ' '), 40)}"` : ''}` : '없음'
    return `[탭 ${id} · 작업 공간 ${space} · ${sp ? '' : '전체 '}탭 ${n}개]`
  }
  const secretGuard = async (id, endpoint, args, info, unreadable) => {
    const [a0, a1] = args
    const kind = inputKind(args)
    const reading = a0 === 'get' && a1 === 'value' && args[2]
    // 비밀번호 칸 정보를 읽지 못했으면(시간 초과) 입력·값 읽기는 열어 두지 않고 거절한다.
    if (unreadable && (kind || reading)) return { ok: false, code: 'secret_unreadable', error: '비밀번호 칸 정보를 지금 읽지 못했습니다. 잠시 뒤 다시 하세요', tab: id }
    if (!info) return null
    if (reading && info.count > 0) return (await isPasswordTarget(id, endpoint, args[2])) ? { ok: false, code: 'secret_input', error: SECRET_READ_MSG, tab: id } : null
    const refuse = { ok: false, code: 'secret_input', error: SECRET_INPUT_MSG, tab: id }
    if (kind === 'target' && info.count > 0) return (await isPasswordTarget(id, endpoint, a1)) ? refuse : null
    // find <찾는 법> <값> fill|type: 어느 칸이 걸릴지 앱이 미리 알 수 없으므로, 비밀번호 칸이 있는 탭에서는 거절한다
    if (kind === 'find' && info.count > 0) return refuse
    if (kind === 'focus' && info.focused) return refuse
    return null
  }
  // 탭 목록·대화 상자 거절처럼 run 밖의 답도 같은 가림을 지난다: 모든 탭의 지금 값과 마지막으로 읽은 값(M4-4 리뷰 must 3)
  const allSecrets = async () => {
    const out = []
    for (const t of tabs.list?.() ?? []) {
      if (typeof tabs.passwordInfo === 'function') out.push(...((await tabs.passwordInfo(t.id))?.values ?? []))
      out.push(...(tabs.lastSecretsOf?.(t.id) ?? []))
    }
    return out
  }
  // 쿠키 값(M7-1): 탭 관리가 Electron 쿠키 저장소에서 읽어 짧게 캐시한다. 없는 탭 관리(가짜 탭)는 빈 목록. 항목은 글자 또는 { value, sensitive }.
  const cookieItems = async (id, fresh = false) => {
    try {
      return (id ? await tabs.cookieValuesOf?.(id, { fresh }) : await tabs.allCookieValues?.()) ?? []
    } catch {
      return []
    }
  }
  const cookieSecrets = async (id, fresh = false) => cookieSecretForms(await cookieItems(id, fresh))
  // 저장소 값(M7-8): 그 탭의 localStorage·sessionStorage 값과, 다른 탭에서 앞서 읽어 둔 값
  const storageSecrets = async (id, fresh = false) => {
    try {
      return storageSecretForms([...((id ? await tabs.storageValuesOf?.(id, { fresh }) : []) ?? []), ...(tabs.cachedStorageValues?.() ?? [])])
    } catch {
      return []
    }
  }
  // ── 출력 관문(D-18) ──
  // AI 에게 나가는 모든 것(run 답·오류·영수증·탭 목록·대화 상자 문구·사람 차례 답, mab js 걸음의 답도 같은 요청이다)은 이 함수 하나를 지난다.
  // 가리는 것: 비밀번호 칸 값, 쿠키 값(로그인 쿠키는 짧아도 쿠키 꼴 문맥에서), 저장소 값, 주소에서 본 로그인 표 값(기억), 다리 토큰.
  // 표 값 기억은 핸들러 수명 메모리에만 둔다(디스크·기록에 쓰지 않음).
  const tickets = new Set()
  const learn = (v) => {
    for (const t of ticketValuesIn(v)) {
      tickets.add(t)
      if (tickets.size > 200) tickets.delete(tickets.values().next().value)
    }
  }
  const tokenOf = (ep) => {
    try {
      return ep ? new URL(ep).pathname.replace(/^\//, '') : ''
    } catch {
      return ''
    }
  }
  const allTokens = () => (tabs.list?.() ?? []).map((t) => tokenOf(tabs.endpointOf?.(t.id))).filter(Boolean)
  const gate = async (value, { id = null, endpoint = null, secrets = [], fresh = false } = {}) => {
    learn(value)
    for (const t of tabs.list?.() ?? []) learn(tabs.urlOf?.(t.id) ?? '')
    const passwords = [...secrets, ...(tabs.list?.() ?? []).flatMap((t) => tabs.lastSecretsOf?.(t.id) ?? [])]
    const items = await cookieItems(id, fresh)
    const all = id ? await cookieItems(null) : items
    const cookies = cookieSecretForms([...items, ...all])
    const context = cookieContextForms([...items, ...all])
    const storage = await storageSecrets(id, fresh)
    const tokens = [...new Set([tokenOf(endpoint), ...allTokens()].filter(Boolean))]
    return resolveClips(maskPolicy.apply(value, { tokens, passwords, cookies, context, storage, tickets: [...tickets] })) // 관문이 가린 뒤에 표지 자리를 자른다(M10-7 must 6)
  }
  const maskAll = async (v) => gate(v, { secrets: await allSecrets() })
  // ── 로그인한 탭(D-18): 정의 넷 가운데 하나라도 겪으면 닫힐 때까지 풀리지 않는다 ──
  // 진짜 탭 관리자는 strictOf 로 직접 알려 준다(비밀번호 칸·사람 차례·로그인 사이트·탐침 실패를 탭 안에서 세고 표시). 가짜 탭(잠긴 시험)은 이 핸들러가 같은 정의로 센다.
  const localStrict = new Set()
  const noteStrict = (id, why) => {
    localStrict.add(id)
    if (typeof tabs.markStrict === 'function') tabs.markStrict(id, why)
  }
  const isStrict = (id, info, unreadable) => {
    // strictOf 가 있어도 아래 대체 판정을 건너뛰지 않는다: 진짜 앱에서 탐침이 없거나 못 읽은 탭도 영구 엄격(M7-13 must 6)
    if (typeof tabs.strictOf === 'function' && tabs.strictOf(id)) return true
    if (localStrict.has(id)) return true
    let why = null
    if (typeof tabs.passwordInfo !== 'function') {
      if (realTabs) why = 'noprobe' // 조건 1: 진짜 앱에서 탐침 함수가 없거나 주입되지 않은 탭은 로그인한 탭
    } else if (unreadable && !tabs.dialogOf?.(id)) why = 'probe' // 정의 4: 탐침 함수가 있는데 못 읽음(대화 상자 때문은 아님)
    else if (info?.count > 0) why = 'password' // 정의 1
    else if (tabs.humanTurnOf?.(id) && tabs.humanTurnOf(id).reason !== 'handoff') why = 'human' // 정의 2
    if (why) noteStrict(id, why)
    return !!why
  }
  // 탭을 막 만든 뒤: 앞 셈 0 으로 보고, 풀림이면 답에 receipt.loggedOut (처음 연 쪽이 곧바로 로그인 쪽이어도 같다)
  const withLoggedOut = async (info) => {
    if (typeof tabs.loginCheck !== 'function' || !info?.id) return info
    const loggedOut = await tabs.loginCheck(info.id, { count: 0, t0: 0 })
    return loggedOut ? { ...info, receipt: { loggedOut } } : info
  }
  const inner = async function handle(req) {
    const op = req?.op
    // 사람이 "다 했음"을 눌러 풀릴 때까지 기다린다. 사람 차례가 아니면 곧바로 { waited: false }.
    if (op === 'wait-human') {
      const id = typeof req.tab === 'string' ? req.tab.trim() : ''
      if (!id) return { ok: false, code: 'need_tab', error: NEED_TAB }
      const miss = tabOrError(id)
      if (miss) return miss
      if (!tabs.humanTurnOf?.(id)) return { ok: true, data: { waited: false } }
      const ms = Math.min(Number(req.timeoutMs) > 0 ? Number(req.timeoutMs) : WAIT_HUMAN_DEFAULT_MS, MAX_TIMER_MS)
      const r = await tabs.waitHuman(id, ms)
      if (r.status === 'timeout') return { ok: false, code: 'wait_timeout', error: `${Math.round(ms / 1000)}초 안에 사람이 "다 했음"을 누르지 않았습니다. 다시 기다리려면 mab --tab ${id} wait-human`, tab: id }
      if (r.status === 'gone') return { ok: false, code: 'no_tab', error: `탭 ${id} 가 닫혔습니다`, tab: id }
      if (r.status === 'none') return { ok: true, data: { waited: false } }
      return { ok: true, data: await maskAll({ waited: true, before: r.before, now: tabs.urlOf?.(id) ?? '' }) }
    }
    // 도우미 표지가 여는 모든 길의 한 판정(M7-3-fix): 시험 모드이고, 그 탭 쪽 주소가 127.0.0.1·localhost·[::1] 일 때만. 주소를 모르면(빈 글) 거절. helperOriginOf 자체가 없는 탭 관리(잠긴 옛 시험의 가짜 탭)만 예전처럼 통과 — 실제 Tabs 에는 항상 있다.
    const helperAllowed = (r, id, selector) => testMode && r.helper === true && (typeof tabs.helperOriginOf !== 'function' || isLocalOrigin(tabs.helperOriginOf(id, selector)))
    // 시험 도우미 전용(시험 모드만): 사람이 "다 했음"(passOn 이면 "그대로 넘기기")을 누른 것을 대신한다
    if (op === 'human-done') {
      if (!(testMode && req.helper === true)) return { ok: false, code: 'secret_input', error: SECRET_INPUT_MSG }
      const id = typeof req.tab === 'string' ? req.tab.trim() : ''
      if (!id) return { ok: false, code: 'need_tab', error: NEED_TAB }
      const miss = tabOrError(id)
      if (miss) return miss
      if (!helperAllowed(req, id)) return { ok: false, code: 'secret_input', error: HELPER_ORIGIN_MSG, tab: id }
      if (typeof tabs.humanDone !== 'function') return { ok: false, code: 'unsupported', error: '사람 차례를 지원하지 않는 탭 관리입니다', tab: id }
      return { ok: true, data: await tabs.humanDone(id, { force: req.passOn === true }), tab: id }
    }
    if (op === 'tab-list') {
      const secrets = await allSecrets() // 모든 탭을 한 번 훑어 새로 생긴 비밀번호 칸을 로그인한 탭(strict)으로 센 뒤 목록을 만든다
      return { ok: true, data: await gate({ tabs: tabs.list().map((t) => (t.dialog ? { ...t, dialog: shownDialog(t.dialog) } : t)) }, { secrets }) }
    }
    if (op === 'tab-create') {
      const url = typeof req.url === 'string' && req.url ? req.url : 'about:blank'
      if (req.space) {
        const sp = spaces.get(req.space)
        if (!sp) return { ok: false, code: 'usage', error: `작업 공간 ${req.space} 가 없습니다 (mab space list)` }
        const full = spaces.full(sp.id) // 확인과 만들기 사이에 기다림이 없어 동시에 와도 한도를 넘지 않는다
        if (full) return limitFail(sp.id, full)
        try {
          return { ok: true, data: await maskAll(await withLoggedOut(await tabs.create({ url, owner: sp.name, space: sp.id, openedBy: 'agent', activate: true }))) }
        } catch (e) {
          return tabOpenFailed(e)
        }
      }
      let info
      try {
        info = await tabs.create({ url, owner: typeof req.session === 'string' && req.session ? req.session : null, activate: true })
      } catch (e) {
        return tabOpenFailed(e)
      }
      return { ok: true, data: await maskAll(await withLoggedOut(info)) }
    }
    // 사람이 남긴 로그인을 지운다(M5-2). 열린 탭의 쿠키는 건드리지 않는다. 답에는 쿠키 정보가 없다.
    // M12-5(G36, D-17 A): 사이트 안내. 글은 앱이 읽어 관문을 지난 뒤에만 돌려준다(명령줄이 파일을 직접 읽지 않음). 글 한도는 관문 뒤에 자른다.
    // M12-8 must 2: `mab skill` 끝의 이름 목록도 앱이 읽어 관문을 지난 뒤에만 준다(앱이 꺼져 있으면 줄이 없다).
    if (op === 'site-list') return { ok: true, data: { names: await maskAll(siteNames(sitesDir())) } }
    if (op === 'site-guide') {
      const name = req.name
      if (!isSiteName(name)) return { ok: false, code: 'usage', error: '사이트 이름은 글자·숫자·-·_ 만 쓰고 첫 글자는 글자나 숫자여야 합니다(32자까지)' }
      const dir = sitesDir()
      const file = path.join(dir, `${name}.md`)
      const names = () => siteNames(dir)
      const notFound = () => ({ ok: false, code: 'site_not_found', error: `사이트 안내 ${name} 가 없습니다. ${names().length ? `있는 안내: ${names().join(' · ')}` : `안내가 하나도 없습니다(폴더 ${dir} 를 만들고 <이름>.md 를 둡니다)`}` })
      let dst
      try {
        dst = fs.lstatSync(dir)
      } catch {
        return notFound() // 읽기 요청은 폴더를 만들지 않는다(주인 앱 자리에 부작용 없음)
      }
      if (!dst.isDirectory()) return { ok: false, code: 'site_bad', error: 'sites 자리가 폴더가 아니거나 링크라 읽지 않았습니다' }
      // 열기 전에 lstat 으로 보통 파일인지 본다. FIFO·장치는 open 에서 멈출 수 있어 열지 않는다.
      let pre
      try {
        pre = fs.lstatSync(file)
      } catch (e) {
        return e?.code === 'ENOENT' ? notFound() : { ok: false, code: 'site_bad', error: `사이트 안내 ${name} 를 읽을 수 없어 읽지 않았습니다` }
      }
      if (!pre.isFile() || pre.nlink > 1) return { ok: false, code: 'site_bad', error: `사이트 안내 ${name} 는 보통 파일이 아니거나(링크·특수 파일·하드 링크) 읽지 않았습니다` }
      let fd
      try {
        // O_NONBLOCK: 검사와 열기 사이에 바뀌어도 open 이 멈추지 않는다. 연 뒤 fstat 으로 같은 파일인지 다시 본다.
        fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      } catch (e) {
        return e?.code === 'ENOENT' ? notFound() : { ok: false, code: 'site_bad', error: `사이트 안내 ${name} 는 보통 파일이 아니거나(링크 등) 읽을 수 없어 읽지 않았습니다` }
      }
      try {
        const st = fs.fstatSync(fd)
        if (!st.isFile() || st.nlink > 1 || st.ino !== pre.ino || st.dev !== pre.dev) return { ok: false, code: 'site_bad', error: `사이트 안내 ${name} 는 보통 파일이 아니거나 읽는 사이 바뀌어 읽지 않았습니다` }
        if (st.size === 0) return { ok: true, data: { text: `빈 안내입니다(${name}.md 에 글이 없습니다)` } }
        const buf = Buffer.alloc(Math.min(st.size, SITE_READ_MAX))
        fs.readSync(fd, buf, 0, buf.length, 0)
        let text = buf.toString('utf8')
        if (text.endsWith('\uFFFD') && st.size > buf.length) text = text.slice(0, -1) // 읽기 한도에서 잘린 글자
        const more = st.size > buf.length || [...text].length > SITE_CLIP_CHARS
        const loose = []
        if (dst.mode & 0o077) loose.push('폴더')
        if (st.mode & 0o077) loose.push('파일')
        const warn = loose.length ? `주의: sites ${loose.join('·')} 권한이 느슨합니다(0700·0600 이어야 함). 고치기: chmod 700 '${dir}'; chmod 600 '${file}'` : ''
        // 글 → 표지로 싸서 관문 → 표지 풀며 자르기(관문 뒤 자르기). 더 있음 줄도 같은 관문을 지난다.
        const masked = await maskAll(clipMark(text, SITE_CLIP_CHARS))
        return { ok: true, data: { text: `${masked}${more ? `\n… 더 있음(앞 ${SITE_CLIP_CHARS}자만 보임)` : ''}`, ...(warn ? { warn: await maskAll(warn) } : {}) } }
      } finally {
        fs.closeSync(fd)
      }
    }
    if (op === 'login-forget') {
      if (typeof loginKeep?.forget !== 'function') return { ok: false, code: 'login_keep_off', error: '로그인 유지가 켜져 있지 않아 지울 수 없습니다' }
      let had
      try {
        had = await loginKeep.forget()
      } catch {
        return { ok: false, code: 'login_forget_failed', error: '남긴 로그인을 지우지 못했습니다. 이번 실행 동안은 남기지 않습니다. 파일 권한을 확인한 뒤 다시 시도하세요' }
      }
      const tail = '이번 실행 동안은 다시 남기지 않습니다. 열린 탭의 로그인은 그대로입니다. 끝내려면 사이트에서 로그아웃하세요'
      return { ok: true, data: { forgot: !!had, message: had ? `남긴 로그인을 지웠습니다. ${tail}` : `남긴 로그인이 없습니다. ${tail.replace('다시 남기지', '남기지')}` } }
    }
    // 작업 공간(D-09 A): 만들기·목록·끝내기, 사람 탭 받아 쓰기·돌려주기
    if (op === 'space-create') {
      let made
      try {
        made = await spaces.create({ name: req.name ?? req.session, url: typeof req.url === 'string' && req.url ? req.url : undefined })
      } catch (e) {
        return tabOpenFailed(e)
      }
      if (made?.space && typeof (req.name ?? req.session) === 'string' && String(req.name ?? req.session).trim()) spaceFull.set(made.space, String(req.name ?? req.session).trim().slice(0, 400))
      // 첫 탭이 곧바로 로그인 쪽이어도 tab-create 와 같게 판정한다(M6-7)
      const lo = made?.tab && req.url && typeof tabs.loginCheck === 'function' ? await tabs.loginCheck(made.tab, { count: 0, t0: 0 }) : null
      return { ok: true, data: await maskAll(lo ? { ...made, receipt: { loggedOut: lo } } : made) }
    }
    if (op === 'space-list') return { ok: true, data: { spaces: spaces.list() } }
    if (op === 'space-finish' || op === 'tab-adopt' || op === 'tab-release') {
      const r =
        op === 'space-finish'
          ? await spaces.finish(req.space, Array.isArray(req.keep) ? req.keep.filter((k) => typeof k === 'string') : [])
          : op === 'tab-adopt'
            ? spaces.adopt(req.tab, req.space)
            : spaces.release(req.tab)
      if (r.code === 'tab_limit') return limitFail(r.space, spaces.full(r.space, 0) ?? { limit: spaceMaxTabs() }, '탭을 더 받을')
      return r.error ? { ok: false, code: r.code ?? 'usage', error: r.error } : { ok: true, data: r }
    }
    // M12-2(G31): 되찾기. 목록은 관문을 지나고, 받기는 주인 없는 작업 공간·끝낸 작업 공간 탭만(사람이 연 탭·살아 있는 작업 공간은 거절)
    if (op === 'space-reclaim') {
      if (!Array.isArray(req.ids) || !req.ids.length) {
        const list = spaces.reclaimable().map((c) => ({ ...c, title: clipMark(String(c.title), 80) }))
        return { ok: true, data: await maskAll({ reclaimable: list }) }
      }
      const r = spaces.reclaim(req.ids.filter((x) => typeof x === 'string'), typeof req.into === 'string' ? req.into : '')
      if (r.code === 'tab_limit') return limitFail(r.space, spaces.full(r.space, 0) ?? { limit: spaceMaxTabs() }, '탭을 더 받을')
      return r.error ? { ok: false, code: r.code ?? 'usage', error: r.error } : { ok: true, data: r }
    }
    if (op === 'space-handoff' || op === 'space-takeover')
      return { ok: false, code: 'usage', error: '작업 공간 단위 넘기기는 다음 판입니다. 탭 하나를 사람에게 넘기려면 mab --tab <id> handoff [메모], 되찾으려면 mab --tab <id> takeover 를 쓰세요' }
    // 손으로 넘기기(M7-5): 그 탭을 사람 차례(까닭 handoff)로 연다. 메모는 띠에만(앱 기록에는 길이만).
    if (op === 'handoff') {
      const id = typeof req.tab === 'string' ? req.tab.trim() : ''
      if (!id) return { ok: false, code: 'need_tab', error: NEED_TAB }
      const miss = tabOrError(id)
      if (miss) return miss
      if (typeof tabs.humanHandoff !== 'function') return { ok: false, code: 'unsupported', error: '사람 차례를 지원하지 않는 탭 관리입니다', tab: id }
      if (req.note !== undefined && typeof req.note !== 'string') return { ok: false, code: 'usage', error: '메모는 글이어야 합니다: mab --tab <id> handoff [메모]', tab: id }
      // 메모: 줄바꿈은 빈칸으로, 200자까지만(띠 글자 넘침 막기)
      const note = typeof req.note === 'string' && req.note.trim() ? req.note.replace(/[\r\n]+/g, ' ').trim().slice(0, HANDOFF_NOTE_MAX) : null
      const cur = tabs.humanTurnOf?.(id)
      if (cur) return { ok: false, code: 'human_turn', error: `이미 사람 차례입니다(까닭 ${cur.reason}). mab --tab ${id} wait-human 으로 기다리세요`, tab: id }
      if (!tabs.humanHandoff(id, note)) return { ok: false, code: 'human_turn', error: `이미 사람 차례입니다. mab --tab ${id} wait-human 으로 기다리세요`, tab: id }
      return { ok: true, data: await maskAll({ handedOff: true, reason: 'handoff', ...(note ? { note } : {}) }), tab: id }
    }
    // 되찾기: 에이전트가 스스로 넘긴 탭만. 풀림·기본 인증으로 생긴 사람 차례는 사람이 "다 했음"을 눌러야 풀린다.
    if (op === 'takeover') {
      const id = typeof req.tab === 'string' ? req.tab.trim() : ''
      if (!id) return { ok: false, code: 'need_tab', error: NEED_TAB }
      const miss = tabOrError(id)
      if (miss) return miss
      const cur = tabs.humanTurnOf?.(id)
      if (!cur) return { ok: false, code: 'usage', error: `탭 ${id} 는 사람 차례가 아닙니다. 되찾을 것이 없습니다 (넘기려면 mab --tab ${id} handoff [메모])`, tab: id }
      if (cur.reason !== 'handoff') return { ok: false, code: 'human_turn', error: `탭 ${id} 의 사람 차례는 로그인 풀림·기본 인증 때문에 생겼습니다. 사람이 앱 창에서 "다 했음"을 눌러야 풀립니다. mab --tab ${id} wait-human 으로 기다리세요`, tab: id }
      const r = await tabs.humanTakeover?.(id)
      if (r?.refused && r.reason && r.reason !== 'unreadable') return { ok: false, code: 'human_turn', error: `탭 ${id} 에 로그인 칸이 새로 보여 되찾을 수 없습니다. 사람이 앱 창에서 "다 했음"을 눌러야 풀립니다. mab --tab ${id} wait-human 으로 기다리세요`, tab: id }
      if (!r?.released) return { ok: false, code: 'human_turn', error: `탭 ${id} 를 되찾지 못했습니다`, tab: id }
      return { ok: true, data: await maskAll({ tookOver: true, now: tabs.urlOf?.(id) ?? '' }), tab: id }
    }
    if (op === 'tab-close' || op === 'tab-show') {
      if (typeof req.tab !== 'string' || !req.tab.trim()) return { ok: false, code: 'need_tab', error: NEED_TAB }
      const miss = tabOrError(req.tab)
      if (miss) return miss
      if (op === 'tab-show') return { ok: true, data: { shown: tabs.activate(req.tab), tab: req.tab } }
      if (!spaces.closable(tabs.get(req.tab))) return { ok: false, code: 'usage', error: HUMAN_TAB(req.tab) }
      navJobs.delete(req.tab)
      framed.delete(req.tab)
      frameLink.forget(req.tab)
      await tabs.close(req.tab) // 데몬 close 는 tabs.beforeClose 에서 기다려 끝낸다(사람이 × 로 닫을 때도 같은 길)
      return { ok: true, data: { closed: req.tab } }
    }
    if (op === 'label-state') {
      if (!testMode) return { ok: false, code: 'usage', error: `모르는 요청입니다: ${String(op).slice(0, 40)}` }
      return { ok: true, data: await maskAll({ last: lastLabel, shown: labelShown() }) }
    }
    if (op === 'run') {
      if (req.label !== undefined && (typeof req.label !== 'string' || !req.label.trim())) return { ok: false, code: 'usage', error: '--label 에 값이 없습니다. 쓰는 법: --label "<짧은 설명>" (예: mab --tab t1 click "#b" --label "제출 단추 누름")' }
      if (req.label !== undefined && !LABEL_CMDS.has(req.args?.[0])) return { ok: false, code: 'usage', error: LABEL_USAGE }
      const origLabelCmd = LABEL_CMDS.has(req.args?.[0]) // M12-audit must 2: text=·loc= 가 find 로 바뀌기 전, 사용자가 낸 원래 명령 기준
      const t0 = Date.now() // 이동 한도는 요청이 앱에 닿은 때부터 잰다
      if (!Array.isArray(req.args) || req.args.length === 0 || req.args.some((a) => typeof a !== 'string'))
        return { ok: false, code: 'usage', error: '명령이 비었습니다 (예: mab --tab t1 get title)' }
      // 시험 도우미 표지는 시험 모드 앱만 받는다. 아니면 무엇이든 한 줄로 거절한다(M4-4 리뷰 must 4).
      if (req.helper !== undefined && !(testMode && req.helper === true)) return { ok: false, code: 'secret_input', error: SECRET_INPUT_MSG }
      // 명령 이름보다 앞에 옵션을 두면(예: --json batch) 아래 검사가 명령 이름을 잘못 읽는다. 명령 이름을 먼저 쓰게 한다(M2-1 확인).
      if (req.args[0].startsWith('-')) return { ok: false, code: 'usage', error: `명령 이름을 먼저 적으세요 (옵션은 명령 뒤에): ${req.args[0]} … 쓰는 법: mab --tab <id> <명령> [인자 …] [옵션]` }
      const loc = locSelector(req.args)
      if (loc?.error) return { ok: false, code: 'usage', error: loc.error }
      const nth = nthSelector(loc ? loc.args : req.args)
      if (nth?.error) return { ok: false, code: 'usage', error: nth.error }
      req = { ...req, args: ceilTimeoutArgs(textSelector(nth ? nth.args : loc ? loc.args : req.args)) }
      // M11-2(G24): 키 이름의 ControlOrMeta 를 이 컴퓨터 몫(맥 Meta, 그 밖 Control)으로 바꾼다. 아래 모든 판정(비밀번호 칸·넣기 한 자리·분류표)과 엔진이 바뀐 이름을 본다.
      if (['press', 'key', 'keydown', 'keyup'].includes(req.args[0]) && typeof req.args[1] === 'string') req = { ...req, args: [req.args[0], resolveControlOrMeta(req.args[1]), ...req.args.slice(2)] }
      const blocked = blockedReason(req.args)
      if (blocked) return { ok: false, code: 'usage', error: blocked }
      const id = typeof req.tab === 'string' ? req.tab.trim() : ''
      if (!id) return { ok: false, code: 'need_tab', error: NEED_TAB }
      const miss = tabOrError(id)
      if (miss) return miss
      // loc= 는 주 문서 줄에서만 나간다(칸 안 줄에는 붙이지 않음). 칸을 고른 상태에서 쓰면 다른 문서의 같은 선택자를 누르게 되므로, 그 칸에서 같은 요소임을 확인할 길이 없어 거절한다(M10-7 must 3).
      if (loc && framed.has(id)) return { ok: false, code: 'usage', error: LOC_IN_FRAME_MSG, tab: id }
      const shape = argShapeError(id, engineView(req.args))
      if (shape) return { ok: false, code: 'usage', error: shape, tab: id }
      if (tabs.whenReady) await tabs.whenReady(id) // 새 창으로 막 생긴 탭: 적재 끝이나 대화 상자가 뜰 때까지
      if (!tabs.endpointOf(id)) {
        // M12-6-fix3: 몇 초 넘게 계속 안 열리는 탭이면 기다리지 말고 닫고 새로 열라고 알린다
        const since = notReadySince.get(id) ?? Date.now()
        notReadySince.set(id, since)
        const long = Date.now() - since >= notReadyHintMs()
        return { ok: false, code: 'not_ready', error: long ? `탭 ${id} 가 계속 열리지 않습니다. 이 탭을 닫고(mab tab close ${id}) 새로 여세요` : `탭 ${id} 가 아직 열리는 중입니다. 조금 뒤 다시 하세요`, tab: id }
      }
      notReadySince.delete(id)
      const endpoint = tabs.endpointOf(id)
      let args = req.args
      let view = engineView(args) // 판정은 엔진이 읽는 꼴(공통 옵션을 뺀 명령과 위치 인자)로 한다
      const dialog = tabs.dialogOf?.(id)
      if (dialog && args[0] !== 'dialog') return { ok: false, code: 'dialog_open', error: await maskAll(dialogMessage(id, dialog)), tab: id }
      if (!dialog && args[0] === 'dialog' && args[1] !== 'status' && tabs.dialogOf) return { ok: false, code: 'no_dialog', error: `탭 ${id} 에 떠 있는 대화 상자가 없습니다`, tab: id }
      // 시험 모드에서 시험 도우미(사람 몫)만: 비밀번호를 엔진 인자로 보내지 않고 탭 디버거로 넣는다
      if (testMode && req.helper === true && args[0] === 'fill' && args.length === 3 && tabs.helperFill) {
        if (!helperAllowed(req, id, args[1])) return { ok: false, code: 'secret_input', error: HELPER_ORIGIN_MSG, tab: id }
        const done = await tabs.helperFill(id, args[1], args[2])
        return done ? { ok: true, data: { filled: true }, tab: id } : { ok: false, code: 'not_found', error: `시험 도우미: ${args[1]} 칸을 찾지 못했습니다`, tab: id }
      }
      // 없는 파일 올리기: 엔진을 부르기 전에 어느 파일인지 알려 거절한다(G8). 상대 경로는 부른 쪽 폴더(cwd) 기준.
      if (args[0] === 'upload' || args[0] === 'pick') {
        if (!view.slice(2).some((f) => f !== '' && !f.startsWith('-')) && !view.slice(2).some((f) => f === '')) return { ok: false, code: 'usage', error: args[0] === 'pick' ? USE_PICK : USE_UPLOAD, tab: id }
        if (view.slice(2).some((f) => f === '')) return { ok: false, code: 'usage', error: '올릴 파일 이름이 빈 문자열입니다', tab: id }
        const isFolder = view.slice(2).filter((f) => !f.startsWith('-')).map((f) => path.resolve(req.cwd ?? '/', f)).find((f) => isDir(f))
        if (isFolder) return { ok: false, code: 'usage', error: `올릴 것은 파일이어야 합니다 (폴더임: ${isFolder})`, tab: id }
        const missing = view.slice(2).filter((f) => !f.startsWith('-')).find((f) => !fs.existsSync(path.resolve(req.cwd ?? '/', f)))
        if (missing) return { ok: false, code: 'usage', error: `올릴 파일이 없습니다: ${path.resolve(req.cwd ?? '/', missing)}`, tab: id }
      }
      // 이동 중 명령 한도, 앞쪽(M8-2): 이동 중인 문서에서는 비밀번호 칸 훑기가 몇 초 걸려 한도를 넘기므로, 사람 차례·로그인한 탭으로 이미 알려진 탭이 아니면 훑기 전에 기다린다(끝난 뒤 새 문서를 훑는다). 알려진 탭은 아래 거절이 먼저다.
      if (!NAV_WAIT_EXEMPT.has(args[0]) && !tabs.humanTurnOf?.(id) && !tabs.strictOf?.(id) && !localStrict.has(id) && isNavigating(id)) {
        const stop = await waitNavigation(id, endpoint, args, t0)
        if (stop) return stop
      }
      let anyNow = docGen(id, true) // 칸 적재까지 센 세대의 기준(비밀번호 칸이 새로 생겼나 다시 살필 계기, 거절 근거 아님)
      const gen0 = docGen(id) // 문서 세대(M7-13 must 5): 이 판정과 엔진 실행이 같은 문서인지 실행 직전에 견준다
      const human0 = !!tabs.humanTurnOf?.(id) && tabs.humanTurnOf(id).reason !== 'handoff'
      const turn0 = !!tabs.humanTurnOf?.(id) // 명령이 왔을 때 이미 사람 차례였나(시험 도우미만 여기까지 온다)
      const info = typeof tabs.passwordInfo === 'function' ? await tabs.passwordInfo(id) : null
      const unreadable = typeof tabs.passwordInfo === 'function' && !info
      const refused = await secretGuard(id, endpoint, view, info, unreadable)
      if (refused) return refused
      const strict = isStrict(id, info, unreadable)
      // M11-4(G5)·M11-7 must 3(판정 A): prompt 에 글을 넣는 것은 글자 넣기의 한 종류다. prompt 가 뜨기 직전 탐침이 비밀번호 칸 0·로그인 사이트 아님으로 읽힌 탭에서만 허용하고, 그 밖(탐침 실패 포함)은 수락(기본값)·거절만 된다.
      // 쪽 문구가 비밀번호를 묻는지는 글자로 판정하지 않는다. 엔진·디버거 전에 거절하고, 넣기 직전(탭 독점 안)에 한 번 더 본다.
      const dialogText = args[0] === 'dialog' && args[1] === 'accept' && args.length > 2
      if (dialogText) {
        if (strict || typeof tabs.strictOf === 'function' && tabs.strictOf(id)) return { ok: false, code: 'strict_tab', error: PROMPT_TEXT_STRICT_MSG, tab: id }
        const probe = typeof tabs.dialogProbeOf === 'function' ? tabs.dialogProbeOf(id) : info
        if (!probe || !(probe.count === 0)) return { ok: false, code: 'secret_unreadable', error: PROMPT_TEXT_UNKNOWN_MSG, tab: id }
      }
      // 사람 차례인 탭: 읽기 말고는 엔진에 닿기 전에 거절한다(비밀번호 칸 입력 거절이 먼저, 시험 도우미는 지나간다)
      if (!helperAllowed(req, id) && tabs.humanTurnOf?.(id) && !KNOWN_COMMANDS.has(view[0])) return { ok: false, code: 'usage', error: `모르는 명령입니다: ${String(view[0]).slice(0, 40)} (쓰는 법: mab skill)`, tab: id }
      if (!helperAllowed(req, id) && tabs.humanTurnOf?.(id) && !HUMAN_TURN_OK.has(view[0])) return { ok: false, code: 'human_turn', error: humanTurnMessage(id, tabs.humanTurnOf?.(id)?.reason), tab: id }
      // 기본 인증 요구가 걸린 탭: 쪽이 적재 중이라 엔진이 붙지 못하고 16초 뒤 실패한다. 읽기는 앱이 직접 정직하게 답한다(M6-4).
      const authWait = tabs.basicAuthOf?.(id)
      if (authWait && args[0] !== 'dialog') {
        const note = '기본 인증을 기다리는 중 — 사람 차례'
        const sub = view[0] === 'get' ? view[1] : view[0]
        // get count 는 지금 열려 있는 쪽 기준(요구한 쪽은 아직 안 열림), screenshot 은 앱이 그 탭 웹 화면을 찍는다(탭 줄은 안 찍힘)
        if (sub === 'count' && view[0] === 'get' && view[2] && tabs.countOf) {
          const n = await tabs.countOf(id, view[2])
          if (typeof n === 'number') return { ok: true, data: { count: n }, tab: id }
        }
        if (view[0] === 'screenshot' && tabs.captureOf && !view.some((x) => x === '--clip' || String(x).startsWith('--clip='))) {
          const given = view.slice(1).find((x) => !x.startsWith('-'))
          const file = path.resolve(req.cwd ?? '/', given ?? path.join(os.tmpdir(), `mab-shot-${id}-${Date.now()}.png`))
          const png = await tabs.captureOf(id)
          if (png) {
            try {
              fs.writeFileSync(file, png)
              return { ok: true, data: { path: file }, tab: id }
            } catch (e) {
              return { ok: false, code: 'save_failed', error: `사진을 저장하지 못했습니다: ${file}`, tab: id }
            }
          }
        }
        const data = sub === 'url' ? { url: authWait.url } : sub === 'title' ? { title: note } : sub === 'text' ? { text: note, origin: authWait.url } : sub === 'snapshot' ? { snapshot: `${snapshotHeader(id)}\n${note}`, origin: authWait.url, refs: {} } : null
        if (data) return { ok: true, data: await maskAll(data), tab: id }
        return { ok: false, code: 'human_turn', error: `${note}입니다. 이 탭은 기본 인증 입력을 기다리는 동안 쪽이 열리지 않아 ${view[0]} 는 할 수 없습니다. get url·title·text·count, snapshot, screenshot 만 됩니다. mab --tab ${id} wait-human 으로 기다리세요`, tab: id }
      }
      const urlBefore = tabs.urlOf?.(id)
      const navStart = { commits: tabs.commitCountOf?.(id) ?? 0, url: urlBefore }
      const watch = LOGIN_WATCH.has(args[0]) && !(args[0] === 'dialog' && args[1] === 'status') && typeof tabs.loginBegin === 'function' && typeof tabs.loginCheck === 'function'
      const loginBegin = watch ? await tabs.loginBegin(id) : null
      // 답이 나간 뒤 같은 문서에 로그인 칸이 새로 생긴 것(늦은 풀림): 이 동작은 엔진에 보내지 않고 사람 차례로 거절한다(M6-7)
      if (loginBegin?.late && !helperAllowed(req, id)) return { ok: false, code: 'human_turn', error: humanTurnMessage(id, tabs.humanTurnOf?.(id)?.reason), tab: id }
      // 쪽 안 스크립트: 어느 프레임에든 비밀번호 칸이 있거나(숨은 칸 포함) 사람 차례이면 실행 전에 거절, 칸 정보를 못 읽어도 거절(모르면 막는다, M7-2)
      if (isScriptCommand(view, args)) {
        if (unreadable) return { ok: false, code: 'secret_unreadable', error: '비밀번호 칸 정보를 지금 읽지 못했습니다. 잠시 뒤 다시 하세요', tab: id }
        if (info?.count > 0 || tabs.humanTurnOf?.(id)) return { ok: false, code: 'secret_script', error: SECRET_SCRIPT_MSG, tab: id }
        // M7-8(리뷰 must 6): 첫 탐침 뒤에 새로 나타난 칸(숨은 칸 포함)을 실행 직전에 다시 세어 놓치지 않는다. 있으면 그 탭은 로그인한 탭이 된다.
        if (typeof tabs.passwordInfo === 'function') {
          const again = await tabs.passwordInfo(id)
          if (!again) return { ok: false, code: 'secret_unreadable', error: '비밀번호 칸 정보를 지금 읽지 못했습니다. 잠시 뒤 다시 하세요', tab: id }
          if (again.count > 0) {
            noteStrict(id, 'password')
            return { ok: false, code: 'secret_script', error: SECRET_SCRIPT_MSG, tab: id }
          }
        }
        // 이 명령이 읽거나 지우기 전의 저장소 값을 알아 두어 반환에서 가린다
        await tabs.storageValuesOf?.(id, { fresh: true })
      }
      if (classify(args, view).tier === 'all') return { ok: false, code: 'usage', error: allTabsMessage('--restore-check-fn'), tab: id }
      // D-18: 로그인한 탭은 허용 목록(strict.mjs 분류표의 allow 칸)만 엔진에 닿는다. 거절 차례는 옛 코드(secret_input·human_turn·secret_script·secret_unreadable)가 먼저다.
      if (strict && req.label !== undefined) return { ok: false, code: 'strict_tab', error: '로그인한 탭에서는 --label(동작 설명)을 쓰지 않습니다. 설명 없이 같은 명령을 하세요', tab: id }
      if (strict && view[0] === 'pick') return { ok: false, code: 'strict_tab', error: '로그인한 탭에서는 파일 고르기 가로채기(pick)를 쓰지 않습니다. 파일은 사람이 앱 창에서 고르거나, input[type=file] 에 upload <칸> <파일> 로 넣으세요', tab: id }
      if (strict) {
        const cls = classify(args, view)
        if (cls.tier !== 'allow') return { ok: false, code: 'strict_tab', error: strictMessage(cls.why) + (view[0] === 'snapshot' && args.some((a) => a === '--frame' || String(a).startsWith('--frame=')) && !tabs.humanTurnOf?.(id) ? STRICT_FRAME_HINT : ''), tab: id }
        // value 속성에 기댄 읽기 선택자(성공·실패·개수가 숨은 칸의 값을 알려 준다)는 엔진에 닿기 전에 거절(M7-13 must 2)
        if (view[0] === 'get' && ['count', 'text', 'box', 'value'].includes(view[1]) && VALUE_ATTR_SELECTOR.test(String(view[2] ?? '')))
          return { ok: false, code: 'strict_tab', error: '로그인한 탭에서는 value 속성으로 칸을 고르는 읽기를 하지 않습니다. 보이는 칸은 snapshot 으로 읽으세요', tab: id }
        // get value 는 "비밀번호 칸이 아닌 보이는 칸"만: 숨은 칸(CSRF·세션 토큰이 흔한 곳)의 값은 읽지 않는다. 확인하지 못하면(실패·빈 답·이상한 답) 거절한다.
        if (view[0] === 'get' && view[1] === 'value' && view[2]) {
          const no = { ok: false, code: 'strict_tab', error: '로그인한 탭에서는 보이는 일반 칸인지 확인되지 않은 칸의 값을 읽지 않습니다. 화면에 보이는 칸은 snapshot 으로 읽으세요', tab: id }
          let vis, ty
          try {
            vis = await engine.run(id, endpoint, ['is', 'visible', view[2]], { deadline: t0 + commandBudgetMs })
            ty = await engine.run(id, endpoint, ['get', 'attr', view[2], 'type'], { deadline: t0 + commandBudgetMs })
          } catch {
            return no
          }
          const hiddenBox = !!vis?.success && (vis.data?.visible === false || vis.data?.visible === 'false')
          const hiddenType = !!ty?.success && /^hidden$/i.test(String(ty.data?.value ?? ty.data?.result ?? '').trim())
          if (hiddenBox || hiddenType) return no
          // 진짜 앱(createAppHandler 의 realTabs 표지, 또는 탭 관리가 strictOf 를 줌)에서는 확인하지 못하면 거절한다: 조회 실패·빈 답·이상한 답. 앱 없는 옛 가짜 탭(잠긴 시험)은 위 숨음 판정만 본다.
          if (realTabs || typeof tabs.strictOf === 'function') {
            const visible = !!vis?.success && (vis.data?.visible === true || vis.data?.visible === 'true')
            const typed = !!ty?.success && !!ty.data && typeof ty.data === 'object' && ('value' in ty.data || 'result' in ty.data) // type 속성이 없는 칸은 값이 null 로 온다
            if (!visible || !typed || /^password$/i.test(String(ty.data.value ?? ty.data.result ?? '').trim())) return no
          }
        }
      }
      // 이동 중 명령 한도(M8-2, G21): 위 엔진 전 거절을 다 지난 뒤, 엔진 바로 앞. 주 문서 이동이 끝나기를 한도까지 기다리고, 못 끝나면 엔진에 보내지 않는다.
      let genNow = gen0
      if (!NAV_WAIT_EXEMPT.has(args[0]) && isNavigating(id)) {
        const stop = await waitNavigation(id, endpoint, args, t0)
        if (stop) return stop
        // 기다리는 사이 이동이 끝나 새 문서가 되었다: 위 판정은 앞 문서 것이므로 새 문서가 로그인한 탭·사람 차례가 됐는지 다시 보고, 그러면 보내지 않는다(같은 명령을 다시 하게 한다)
        if ((docGen(id) !== gen0 || docGen(id, true) !== anyNow) && !strict) {
          if (await changedAfterGen(id, human0)) return { ok: false, code: 'doc_changed', error: '명령을 확인하는 사이 쪽(문서)이나 로그인 상태가 바뀌어 보내지 않았습니다. 같은 명령을 다시 하세요', tab: id }
          genNow = docGen(id)
          anyNow = docGen(id, true)
        }
      }
      // 조용하면 일찍 끊기(M8-3, G16): 위 엔진 전 거절과 이동 중 기다림을 다 지난 뒤, 엔진 바로 앞. 새 문서가 됐으면 위 확인을 다시 하게 한다(doc_changed).
      if (args[0] !== 'dialog' && args[0] !== 'download' && args[0] !== 'wait') {
        const qst = { gen: genNow, any: anyNow, human0 }
        const quiet = await quietGuard(id, endpoint, args, view, t0, turn0, qst, strict)
        if (quiet) return quiet
        const multi = await multiGuard(id, endpoint, args, view, strict)
        if (multi) return multi
        // 기다리는 사이 세대가 바뀐 적이 있으면(바뀐 직후엔 그 문서의 비밀번호 칸이 아직 안 그려졌을 수 있다) 엔진 바로 앞에서 한 번 더 본다.
        if ((qst.moved || (qst.waited && docGen(id, true) !== qst.any))) {
          if (strict || (await changedAfterGen(id, human0))) return { ok: false, code: 'doc_changed', error: '명령을 확인하는 사이 쪽(문서)이나 로그인 상태가 바뀌어 보내지 않았습니다. 같은 명령을 다시 하세요', tab: id }
          qst.gen = docGen(id)
          qst.any = docGen(id, true)
        }
        genNow = qst.gen
      }
      // 판정과 실행을 같은 문서 세대에 묶는다(M7-13 must 5): 저장소 조회·별도 엔진 실행(위)을 마친 지금, 문서가 바뀌었거나 보호 상태가 올랐으면 엔진에 보내지 않는다.
      // 로그인 안 한 탭에서만 되는 명령과 get value 만 본다(나머지는 로그인한 탭과 다르게 다뤄지지 않는다).
      if (classify(args, view).tier !== 'allow' || (view[0] === 'get' && view[1] === 'value')) {
        const changed = { ok: false, code: 'doc_changed', error: '명령을 확인하는 사이 쪽(문서)이나 로그인 상태가 바뀌어 보내지 않았습니다. 같은 명령을 다시 하세요', tab: id }
        if (docGen(id) !== genNow) return changed
        if (!strict) {
          if (tabs.strictOf?.(id) || localStrict.has(id)) return changed
          const h = tabs.humanTurnOf?.(id)
          if (h && h.reason !== 'handoff' && !human0) return changed
          if (typeof tabs.passwordInfo === 'function') {
            const again = await tabs.passwordInfo(id)
            if (!again) return changed
            if (again.count > 0) {
              noteStrict(id, 'password')
              return changed
            }
          }
          if (docGen(id) !== genNow) return changed
        }
      }
      const reqGate = { ...(req.bind !== undefined ? { bind: req.bind } : {}), ...(typeof req.label === 'string' && req.label.trim() && origLabelCmd ? { label: true } : {}) } // M12-audit must 2: label 유무는 사용자가 낸 원래 명령(req.args) 기준 — 선택자가 find 로 바뀐 뒤 이름이 아니다
      // M12-audit must 3: 앱이 엔진 없이 직접 쓰는 길(prompt 글·pick 파일 넣기)은 쓰는 바로 앞에서 상주 묶기를 다시 본다
      const bindGone = () => req.bind !== undefined && tabs.get?.(id)?.space !== req.bind
      const BIND_GONE = { code: 'bind_outside', error: `탭 ${id} 는 묶인 작업 공간(${req.bind}) 밖입니다` }
      let selectVerify = null
      const guarded0 = classify(args, view).tier !== 'allow' || (view[0] === 'get' && view[1] === 'value') // M11-7 must 6: 허용 등급은 사용자가 낸 원래 명령 기준(select --index 를 값 select 로 바꾼 뒤에도 같다)
      // M11-2(G25): select 의 --index 풀기와 없는 항목 목록. 로그인한 탭은 위 분류표에서 이미 거절됐다(--index 는 표 밖 옵션). 항목은 <select> 요소의 option 만 읽는다.
      if (view[0] === 'select' && !helperAllowed(req)) {
        const sres = await selectStep(id, endpoint, args, view, strict, { cwd: req.cwd, deadline: t0 + commandBudgetMs, gctx: { guarded: true, strict, gen: genNow, ...reqGate } })
        if (sres?.stop) return sres.stop
        // 조회하는 사이 탭이 로그인한 탭이 됐으면(원래 명령이 --index 였던 경우) 엄격 탭의 거절 코드 그대로 엔진 전에 멈춘다
        if (sres?.args && !strict && guarded0 && (tabs.strictOf?.(id) || localStrict.has(id))) return { ok: false, code: 'strict_tab', error: '이 탭은 조회하는 사이 로그인한 탭이 되어 select --index 를 보내지 않았습니다. 로그인한 탭에서는 값이나 보이는 글로 고르세요', tab: id }
        if (sres?.args) { args = sres.args; view = engineView(args); selectVerify = sres.verify ?? null }
      }
      const gctx = { guarded: guarded0, strict, gen: genNow, ...reqGate }
      // 엔진 직전 마지막 사람 차례 확인(M8-8 must 1): 위 확인·기다림을 지나는 사이 사람에게 넘겼거나 풀림이 알려졌으면 보내지 않는다
      if (!helperAllowed(req, id) && tabs.humanTurnOf?.(id) && !HUMAN_TURN_OK.has(view[0])) return { ok: false, code: 'human_turn', error: humanTurnMessage(id, tabs.humanTurnOf?.(id)?.reason), tab: id }
      // M9-5(D-18 끝 절): 비밀번호 칸이 있었던 탭은 글자를 넣는 그 순간(엔진 바로 앞) 대상이 비밀번호 칸이 아님을 확인할 때만 보낸다. 확인 못 하면 거절.
      // 선택자 채우기는 엔진에 속성을 물어 지금 있는 칸을 확인한다(없으면 엔진이 기다리다 늦게 생긴 칸도 같은 물음이 본다). 키보드 직접 입력은 초점을 주 문서에서 끝까지 따라가 본다.
      if (!helperAllowed(req) && tabs.sawPasswordOf?.(id) === true) {
        const kind = inputKind(view)
        const unconfirmed = { ok: false, code: 'secret_unreadable', error: INPUT_UNCONFIRMED_MSG, tab: id }
        if (kind === 'target') {
          // 대상 확인은 엔진 직전 한 자리(frames 의 rawRun)가 한다(M10-7 must 8). 여기서 따로 묻지 않는다.
        } else if (kind === 'find') {
          // M10-1(셋째 고침, 판정 다): 엔진의 find 채우기는 어느 칸에 들어갈지 앱이 넣는 순간 확인할 수 없다(표지 붙인 칸이 채울 수 없으면 쪽의 다른 초점 칸에 들어감). 모르면 막는다: 엔진에 아무것도 보내지 않고 거절.
          return { ok: false, code: 'secret_input', error: FIND_FILL_REFUSED_MSG, tab: id }
        } else if (kind === 'focus' && typeof tabs.focusPlainOf === 'function') {
          if (!(await tabs.focusPlainOf(id))) return unconfirmed
        }
      }
      if (view[0] === 'frame') {
        if (view[1] === 'main') framed.delete(id)
        else framed.add(id)
      }
      let r
      let leaveWatch = null
      if (view[0] === 'find' && inputKind(view) === 'find' && typeof tabs.fillWatchBegin === 'function') await tabs.fillWatchBegin(id) // 엉뚱한 칸 채우기 확인(M10-5)용: 찾을 요소 기억
      if (args[0] === 'dialog' && tabs.handleDialog) {
        // 대화 상자는 앱이 그 탭 디버거로 바로 푼다(엔진은 대화 상자가 뜬 쪽에 새로 붙지 못해 16초 뒤 실패, M2-4 리뷰).
        if (args[1] === 'status') r = { success: true, data: dialog ? { hasDialog: true, ...shownDialog(dialog) } : { hasDialog: false } }
        else if (args[1] === 'accept' || args[1] === 'dismiss') {
          // 글 넣기는 탭 독점 안에서, 보내기 직전 엄격 표지·사람 차례·문서 세대를 다시 본다(must 3: 모든 넣기를 한 자리에서)
          const send = async () => {
            if (bindGone()) return { stop: BIND_GONE }
            if (dialogText) {
              const h = tabs.humanTurnOf?.(id)
              if (tabs.strictOf?.(id) || localStrict.has(id) || (h && h.reason !== 'handoff' && !helperAllowed(req, id))) return { stop: { code: 'strict_tab', error: PROMPT_TEXT_STRICT_MSG } }
              // M12-8 must 11: 손으로 넘긴(handoff) 탭은 읽기만 — 새 글은 넣지 않는다(S13)
              if (h && !helperAllowed(req, id)) return { stop: { code: 'human_turn', error: humanTurnMessage(id, h.reason) } }
              if (docGen(id) !== genNow) return { stop: { code: 'doc_changed', error: DOC_CHANGED_TEXT } }
              // M12-1: 확인한 대화 상자와 글 넣는 순간의 상자가 같은 것인지(독점 정상 길·800ms 예외 길 모두 이 한 자리)
              if (tabs.dialogOf?.(id) !== dialog) return { stop: { code: 'dialog_changed', error: DIALOG_CHANGED_TEXT } }
            }
            return { done: await tabs.handleDialog(id, args[1] === 'accept', args[1] === 'accept' ? args[2] : undefined) }
          }
          const viaChooser = () => withChooser(id, view, async () => ({ sent: await (async () => { if (!dialogText || !frameLink.tryExclusive) return send(); const x = await frameLink.tryExclusive(id, send, DIALOG_LOCK_WAIT_MS); if (!x?.lockBusy) return x; return mayInputWithoutLock(id) ? send() : { stop: { code: 'dialog_lock_busy', error: DIALOG_LOCK_BUSY_MSG } } })() }))
          const wrapped = await viaChooser()
          if (wrapped?.mabCode) return { ok: false, code: wrapped.mabCode, error: wrapped.error, tab: id }
          const sent = wrapped.sent
          if (sent?.stop) return { ok: false, code: sent.stop.code, error: sent.stop.error, tab: id }
          if (sent?.mabCode) return { ok: false, code: sent.mabCode, error: sent.error, tab: id }
          const done = sent.done
          r = done ? { success: true, data: { [args[1] === 'accept' ? 'accepted' : 'dismissed']: true } } : { success: false, mabCode: 'dialog_failed', error: `탭 ${id} 의 대화 상자를 풀지 못했습니다` }
        } else r = { success: false, mabCode: 'usage', error: '쓰는 법: mab --tab <id> dialog accept [글] | dismiss | status' }
      } else if (args[0] === 'pick') {
        // M11-3(G9): 누르면 파일 고르기 창이 열리는 단추. 운영체제 창 없이 가로채(탭 디버거) 정한 파일을 넣는다. 누르기는 다른 click 과 같은 길(엔진 직전 확인 한 자리)로 간다.
        if (typeof tabs.chooserBegin !== 'function') return { ok: false, code: 'unsupported', error: '이 탭은 파일 고르기 가로채기를 지원하지 않습니다', tab: id }
        const files = view.slice(2).filter((f) => !f.startsWith('-')).map((f) => path.resolve(req.cwd ?? '/', f))
        // M11-7 must 7·8: click 부터 파일 넣기까지 하나의 탭 독점 구간. 겹친 pick·다른 명령이 낳은 고르기 신호를 받지 않고(신호 표지는 독점 안에서 잡는다),
        // 넣기 직전에 엄격 표지·사람 차례·본 문서 세대를 다시 본다(바뀌었으면 파일을 넣지 않는다: 가로챈 고르기라 운영체제 창은 뜨지 않고 쪽의 고르기는 그냥 끝난다).
        const pickJob = async () => {
          let tok
          try { tok = await tabs.chooserBegin(id) } catch { return { success: false, data: null, mabCode: 'chooser_unavailable', error: `탭 ${id} 에서 파일 고르기를 가로챌 수 없어 누르지 않았습니다` } }
          try {
            let pr = await runUntilDialog(id, () => frameLink.run(id, endpoint, textSelector(['click', view[1]]), { cwd: req.cwd, deadline: t0 + commandBudgetMs, user: view, helper: helperAllowed(req, id), gctx }))
            if (pr.success) {
              const ev = await tabs.chooserWait(id, tok, 3000)
              const h = tabs.humanTurnOf?.(id)
              if (ev && bindGone()) pr = { success: false, data: null, mabCode: BIND_GONE.code, error: BIND_GONE.error }
              else if (!ev) pr = { success: false, data: null, mabCode: 'no_chooser', error: `누른 곳이 파일 고르기 창을 열지 않았습니다(${files.length}개 파일은 넣지 않음). 누를 곳이 올리기 단추인지 snapshot 으로 보세요. input[type=file] 자체에는 upload <칸> <파일> 을 씁니다` }
              else if (!strict && (tabs.strictOf?.(id) || localStrict.has(id))) pr = { success: false, data: null, mabCode: 'strict_tab', error: '누르는 사이 이 탭이 로그인한 탭이 되어 파일을 넣지 않았습니다' }
              else if (!helperAllowed(req, id) && h) pr = { success: false, data: null, mabCode: 'human_turn', error: humanTurnMessage(id, h.reason) }
              else if (docGen(id) !== genNow) pr = { success: false, data: null, mabCode: 'doc_changed', error: DOC_CHANGED_TEXT }
              else if (ev.mode !== 'selectMultiple' && files.length > 1) pr = { success: false, data: null, mabCode: 'usage', error: `이 고르기는 파일 하나만 받습니다(${files.length}개를 줌). ${USE_PICK}` }
              else if (!(await tabs.chooserFill(id, ev, files))) pr = { success: false, data: null, mabCode: 'pick_failed', error: '파일을 넣지 못했습니다(고르기 대상이 사라졌을 수 있음). 다시 시도하세요' }
              else pr = { success: true, data: { picked: files.map((f) => path.basename(f)) } }
            }
            return pr
          } finally {
            await tabs.chooserEnd(id, tok, 0)
          }
        }
        r = typeof frameLink.exclusive === 'function' ? await frameLink.exclusive(id, pickJob, t0 + commandBudgetMs) : await pickJob()
      } else if (args[0] === 'download') {
        // 엔진은 다리 연결에서 내려받기를 거절하므로 앱이 받는다(D-08 A): 경로를 걸어 두고 누른 뒤 끝날 때까지 기다린다.
        if (args.length < 3 || !tabs.armDownload) return { ok: false, code: 'usage', error: '쓰는 법: mab --tab <id> download <누를 곳> <저장 경로>', tab: id }
        const timeout = Number(args[args.indexOf('--timeout') + 1]) || 30_000
        // 저장 경로는 부른 쪽 폴더 기준으로 푼다(앱이 떠 있는 폴더에 떨어지지 않게, M2-4 리뷰).
        if (!path.isAbsolute(args[2]) && !req.cwd) return { ok: false, code: 'usage', error: `저장 경로는 절대 경로로 적으세요: ${args[2]}`, tab: id }
        const savePath = path.resolve(req.cwd ?? '/', args[2])
        if (isDir(savePath)) return { ok: false, code: 'usage', error: `저장 경로는 파일 이름까지 적으세요 (폴더임: ${savePath})`, tab: id }
        // 같은 탭에 download 를 겹쳐 걸면 뒤 것이 앞 약속을 덮어 파일이 뒤바뀐다(Codex 리뷰): 앞 것이 끝날 때까지 거절한다
        if (tabs.get(id)?.pendingDownload) return { ok: false, code: 'download_pending', error: `탭 ${id} 에서 앞 download 가 아직 기다리는 중입니다. 끝난 뒤 다시 하세요`, tab: id }
        const waiting = tabs.armDownload(id, savePath, timeout)
        r = await runUntilDialog(id, () => withChooser(id, view, () => engine.run(id, endpoint, textSelector(['click', args[1]]), { cwd: req.cwd, deadline: t0 + commandBudgetMs, user: view, helper: helperAllowed(req, id), gctx })))
        // 누르자 대화 상자가 뜨면 내려받기는 시작되지 않는다: 걸어 둔 경로를 풀고 곧바로 알린다
        if (r.success && r.data?.dialogOpened) r = { success: false, mabCode: 'dialog_open', error: dialogMessage(id, tabs.dialogOf(id) ?? { type: 'alert', message: '' }) }
        if (!r.success) tabs.disarmDownload?.(id)
        if (r.success) {
          const rec = await waiting
          r = rec && rec.state === 'completed' ? { success: true, data: rec } : { success: false, mabCode: 'download_failed', error: rec ? `내려받기가 끝나지 않았습니다 (${rec.state}${rec.error ? `: ${rec.error}` : ''})` : `${timeout / 1000}초 안에 내려받기가 시작되지 않았습니다. 누를 곳이 파일 링크인지 snapshot 으로 보세요` }
        }
      } else if (args[0] === 'screenshot' && (parseClipShot(view) !== null)) {
        // M11-2(G44): 엔진에 clip 이 없어 앱이 탭 디버거로 그 구석만 찍는다. 절대 경로만, 경로가 없으면 임시 폴더. 창을 앞으로 올리지 않는다.
        const cs = parseClipShot(view)
        const why = { full: '--clip 은 --full 과 함께 쓰지 않습니다', shape: '--clip 은 x,y,너비,높이 네 숫자(0 이상, 너비·높이는 0 보다 큼)여야 합니다', extra: '--clip 과 함께는 저장 경로 하나만 적을 수 있습니다(선택자 사진은 --clip 없이)' }
        if (cs.error) r = { success: false, mabCode: 'usage', error: `${why[cs.error]}. ${CLIP_USE(id)}` }
        else if (cs.path !== undefined && !path.isAbsolute(cs.path)) r = { success: false, mabCode: 'usage', error: `저장 경로는 절대 경로로 적으세요: ${clipMark(oneLine(cs.path), 200)}. ${CLIP_USE(id)}` }
        else if (cs.path !== undefined && isDir(cs.path)) r = { success: false, mabCode: 'usage', error: `저장 경로는 파일 이름까지 적으세요(폴더임). ${CLIP_USE(id)}` }
        else if (typeof tabs.clipCaptureOf !== 'function') r = { success: false, mabCode: 'unsupported', error: '이 탭은 --clip 사진을 지원하지 않습니다' }
        else {
          const shot = await tabs.clipCaptureOf(id, cs.clip)
          const file = cs.path ?? path.join(os.tmpdir(), `mab-shot-${id}-${Date.now()}.png`)
          if (shot?.out) r = { success: false, mabCode: 'usage', error: `--clip 이 지금 화면(${shot.out.w}×${shot.out.h} CSS 픽셀) 밖으로 나갑니다. x+너비 ≤ ${shot.out.w}, y+높이 ≤ ${shot.out.h} 로 줄이세요. ${CLIP_USE(id)}` }
          else if (!shot?.png) r = { success: false, mabCode: 'screenshot_failed', error: '화면을 찍지 못했습니다. 잠시 뒤 다시 하세요' }
          else {
            try {
              fs.writeFileSync(file, shot.png)
              r = { success: true, data: { path: file } }
            } catch {
              r = { success: false, mabCode: 'save_failed', error: `사진을 저장하지 못했습니다: ${clipMark(oneLine(file), 200)}` }
            }
          }
        }
      } else if (args[0] === 'wait' && args[1] === '--url' && (!args[2] || args[2].startsWith('--'))) {
        return { ok: false, code: 'usage', error: '쓰는 법: mab --tab <id> wait --url <주소 무늬> [--timeout ms]', tab: id }
      } else if (args[0] === 'wait' && args[1] === '--url' && args[2] && tabs.urlOf && tabs.isLoading) {
        // 엔진의 wait --url 은 쪽이 넘어가는 도중에 시작하면 주소가 맞아도 끝까지 기다린다(M2 에서 봄). 앱이 탭 주소를 직접 본다.
        // 60초 한도(S10, M8-8 must 7): 요청이 앱에 닿은 때부터 59초까지만 본다(앞 확인 시간을 포함)
        const timeout = Math.min(Math.ceil(Number(args[args.indexOf('--timeout') + 1])) || 25_000, WAIT_URL_MAX_MS)
        const match = urlMatcher(args[2])
        const end = Math.min(Date.now() + timeout, t0 + WAIT_URL_MAX_MS)
        while (Date.now() < end && !(match(tabs.urlOf(id)) && !tabs.isLoading(id)) && !tabs.dialogOf?.(id)) await sleep(50)
        const url = tabs.urlOf(id)
        const d = tabs.dialogOf?.(id)
        r = match(url) ? { success: true, data: { url } } : d ? { success: false, mabCode: 'dialog_open', error: dialogMessage(id, d) } : { success: false, mabCode: 'wait_url_timeout', error: `${timeout / 1000}초 동안 주소가 ${args[2]} 이 되지 않았습니다. 지금 탭 ${id}: ${url}` }
      } else {
        // 새 이동 명령이 왔는데 앞 이동 명령이 엔진 줄에 남아 있으면 앞 것을 끊는다(이동 멈춤 + 그 탭 데몬 끝내기, M8-1 길): 다시 불러오기가 앞 이동 뒤에 줄 서지 않게
        const leave0 = tabs.leaveBlockCountOf?.(id) ?? 0
        const commit0 = tabs.commitCountOf?.(id) ?? 0
        const mine = NAVIGATIONS.has(args[0]) ? { t: Date.now(), starts: tabs.navStartCountOf?.(id) ?? 0, superseded: false } : null
        if (mine) {
          const prev = navJobs.get(id)
          if (prev) {
            prev.superseded = true
            tabs.stopLoading?.(id)
            await engine.killDaemon?.(id)
          }
          navJobs.set(id, mine)
        }
        try {
          r = await runWithLeaveWatch(id, args, leave0, commit0, () => runWithNavLimit(id, endpoint, args, t0, () => runUntilDialog(id, () => runWithEvalLimit(id, args, () => withChooser(id, view, () => frameLink.run(id, endpoint, engineArgsOf(args), { cwd: req.cwd, timeoutMs: engineCapMs(args), deadline: t0 + commandBudgetMs, user: view, helper: helperAllowed(req, id), gctx })))), navStart))
        } finally {
          if (mine && navJobs.get(id) === mine) navJobs.delete(id)
        }
        // 링크 click 이 일으킨 이동이 나가기 전 확인에 막히면 성공 답은 그대로 두고 영수증에 한 줄만 붙인다(M8-5-fix nice 1): 아래 영수증 뒤에서 셈을 견준다
        if (!mine && r.success && ACTIONS.has(args[0])) leaveWatch = { leave0, commit0 }
        // 나가기 전 확인에 막힌 이동(M8-5): 엔진 오류 글이 아니라 그 탭의 will-prevent-unload 신호로 가른다
        if (mine && !r.success && !r.timedOut && !r.nav && !mine.superseded && args[0] !== 'pushstate' && (tabs.leaveBlockCountOf?.(id) ?? 0) > leave0) {
          r = { success: false, data: null, leave: true, error: `이 쪽이 나가기 전 확인을 걸어 이동하지 않고 쪽에 남았습니다(지금 주소 ${tabs.urlOf?.(id) ?? ''}). 입력을 저장·취소 단추로 끝내거나 사람에게 물어보세요.` }
        }
        if (mine?.superseded && !r.success) r = { success: false, data: null, mabCode: 'superseded', error: `뒤에 온 이동 명령이 이 이동을 대신했습니다. 지금 탭 ${id}: ${tabs.urlOf?.(id) ?? ''}` }
        // 엔진은 화면 밖 요소를 누르지 않고 거절한다: 화면 안으로 굴린 뒤 한 번만 다시 한다(에이전트의 헛걸음 줄이기)
        if (!r.success && /outside the viewport/.test(String(r.error)) && SCROLL_RETRY.has(args[0]) && args[1]) {
          // M12-1: 재시도의 scrollintoview 도 파일 고르기 가로채기 안에서(열렸으면 창 없이 취소하고 no_file)
          const sc = await runUntilDialog(id, () => withChooser(id, view, () => frameLink.run(id, endpoint, ['scrollintoview', args[1]], { cwd: req.cwd, deadline: t0 + commandBudgetMs, user: view, helper: helperAllowed(req, id), gctx })))
          if (sc?.mabCode === 'no_file' || sc?.mabCode === 'chooser_unavailable') r = sc
          else if (!tabs.dialogOf?.(id)) r = await runUntilDialog(id, () => withChooser(id, view, () => frameLink.run(id, endpoint, args, { cwd: req.cwd, deadline: t0 + commandBudgetMs, user: view, helper: helperAllowed(req, id), gctx })))
        }
      }
      // M11-2(G24): 맥에서 엔진의 Meta+a 는 전체 선택이 안 되므로(편집 명령 없음) 엔진이 성공한 뒤 앱이 같은 탭에 selectAll 을 건다. 이미 입력 확인(넣기 한 자리)을 지난 명령에만.
      if (r.success && (view[0] === 'press' || view[0] === 'key') && needsSelectAllAssist(view[1]) && typeof tabs.selectAllOf === 'function') await tabs.selectAllOf(id)
      // --index 로 골랐으면 정말 그 순번이 골라졌는지 다시 읽는다(값이 겹치면 엔진이 다른 항목을 고를 수 있다)
      if (r.success && selectVerify && typeof tabs.selectOptionsOf === 'function') {
        const again = await tabs.selectOptionsOf(id, selectVerify.css, { limit: 1 })
        if (again && again.n === 1 && typeof again.selectedIndex === 'number' && again.selectedIndex !== selectVerify.index) r = { success: false, mabCode: 'select_mismatch', error: `--index ${selectVerify.index} 로 고르려 했으나 지금 골라진 순번은 ${again.selectedIndex} 입니다(같은 값의 항목이 겹칠 수 있음). 값이 다른 항목이나 보이는 글로 고르세요` }
      }
      if (r.success && view[0] === 'find' && !helperAllowed(req)) {
        const wrong = await wrongFillMessage(id, view)
        if (wrong) r = { success: false, data: null, error: wrong, mabCode: 'wrong_field' }
      }
      else if (!r.success && view[0] === 'find' && inputKind(view) === 'find' && typeof tabs.fillCheckOf === 'function') await tabs.fillCheckOf(id, '').catch(() => null) // 실패한 find fill 뒤 관찰자를 쪽에 남기지 않는다(M10-5-fix)
      // eval 은 임의 코드라 글로 판정하지 못한다. 앞뒤로 비밀번호 칸 값을 견주어, 바뀌었으면 앞 값으로 되돌리고 거절한다(M4-4 리뷰 must 2).
      if (view[0] === 'eval' && info?.frames && typeof tabs.passwordInfo === 'function') {
        const after = await tabs.passwordInfo(id)
        if (after?.frames && (info.count > 0 || after.values?.length > 0) && JSON.stringify(after.frames) !== JSON.stringify(info.frames)) {
          await tabs.restorePasswords?.(id, info.frames)
          await tabs.passwordInfo(id)
          return { ok: false, code: 'secret_input', error: SECRET_INPUT_MSG, tab: id }
        }
      }
      if (!r.success && r.timedOut) {
        // 엔진이 스스로 시간 초과로 끊긴 경우도 같은 꼴로: 멈추고 지금 어느 문서인지와 다음에 할 일을 알려 준다.
        const d = tabs.dialogOf?.(id)
        if (d) { r.error = dialogMessage(id, d); r.mabCode = 'dialog_open' }
        else {
          // 옛 문구는 그대로 두고(잠긴 시험) committed·stopped 만 덧붙인다
          r.nav = navCut(id, r.timedOut, navStart)
          r.error = `${r.timedOut / 1000}초 안에 끝나지 않았습니다${r.nav.stopped ? '(멈춘 이동을 끊음)' : ''}. 지금 탭 ${id}: ${r.nav.url} (committed:${r.nav.committed} stopped:${r.nav.stopped}) — 다시 하기 전에 mab --tab ${id} get url 이나 snapshot -i 로 보세요`
        }
      }
      if (r.nav && !r.error) r.error = r.nav.message
      // M11-8: 엔진의 영어 실패 글을 한 자리에서 code 로 가른다(글은 그대로, 끝의 [code url=…]로 상태를 붙임). 길 찾기 실패는 committed 도, 요소 못 찾음은 지금 주소를 싣는다.
      let stateExtra = null
      if (!r.success && !r.mabCode && !r.code && !r.nav && !r.evalCut && !r.leave) {
        const kind = engineFailKind(r.error)
        if (kind) {
          r.mabCode = kind
          const now = tabs.urlOf?.(id) ?? ''
          stateExtra = kind === 'nav_failed' ? { url: now, committed: typeof tabs.commitCountOf === 'function' ? tabs.commitCountOf(id) > navStart.commits : navStart.url !== undefined && now !== navStart.url } : { url: now }
        }
      }
      if (r.evalCut) r.error = r.evalCut.message
      // 쿠키·저장소 읽기는 이름·키만 남긴다. 쓰기(set)·지우기는 지금 규칙 그대로(전체 지우기는 위에서 거절).
      if (r.success && view[0] === 'cookies' && view[1] !== 'set' && view[1] !== 'clear') r.data = maskCookieAnswer(r.data)
      if (r.success && view[0] === 'storage' && (view[1] === 'local' || view[1] === 'session') && view[2] !== 'set' && view[2] !== 'clear') {
        // 목록(키 없이 부름)인지 한 키 읽기인지는 답의 모양이 아니라 보낸 명령으로 가른다(M7-7 must 1)
        const keyed = view[2] === 'get' ? view[3] !== undefined && !String(view[3]).startsWith('-') : view[2] !== undefined && !String(view[2]).startsWith('-')
        r.data = maskStorageAnswer(r.data, { list: !keyed })
      }
      if (r.data && typeof r.data === 'object') delete r.data.lifecycle // 엔진 내부 사정(주소도 들어 있다): 내보내지 않는다
      // 끝맺음(영수증·비밀번호 칸 값 다시 읽기·출력 관문)도 명령의 마감 안에서만 돈다(M10-7 must 9): 마감 뒤 3초까지 못 끝내면 가리지 않은 답을 내지 않고 고정 글의 command_timeout 으로 닫는다.
      const finish = async () => {
        const [receipt0, loggedOut] = await Promise.all([receiptOf(id, args, urlBefore, !!r.nav), loginBegin ? tabs.loginCheck(id, loginBegin) : null])
        const leftOn = leaveWatch && (tabs.leaveBlockCountOf?.(id) ?? 0) > leaveWatch.leave0 && (tabs.commitCountOf?.(id) ?? 0) === leaveWatch.commit0
        const receipt1 = loggedOut ? { ...(receipt0 ?? {}), loggedOut } : receipt0
        const receipt = leftOn ? { ...(receipt1 ?? {}), leaveBlocked: true } : receipt1
        // 내보내기 직전의 비밀번호 칸 값 + 명령 앞의 값(명령이 칸을 비우고 읽는 경우)
        const secrets = typeof tabs.passwordInfo === 'function' ? [...(info?.values ?? []), ...((await tabs.passwordInfo(id))?.values ?? []), ...(tabs.lastSecretsOf?.(id) ?? [])] : []
        // 출력 관문: 명령이 끝난 지금의 쿠키·저장소 값(이 명령이 새로 받은 것 포함)을 새로 읽어 가린다
        const out = (v) => gate(v, { id, endpoint, secrets, fresh: true })
        if (!r.success) {
          // 멈춘 이동 답: 지금 주소도 다른 출력과 같은 관문을 거친다(표·토큰 가림)
          const nav = r.nav ? { code: 'nav_timeout', committed: r.nav.committed, stopped: r.nav.stopped, url: await out(r.nav.url) } : {}
          const leave = r.leave ? { code: 'leave_blocked', url: await out(tabs.urlOf?.(id) ?? '') } : {}
          const cut = r.evalCut ? { code: 'eval_timeout', late: true } : {}
          const extra = stateExtra ? { ...stateExtra, url: await out(stateExtra.url) } : {}
          return { ok: false, ...(r.mabCode ?? r.code ? { code: r.mabCode ?? r.code } : {}), ...extra, ...nav, ...cut, ...leave, error: await out(r.error), tab: id, ...(receipt ? { receipt: await out(receipt) } : {}) }
        }
        const data = r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? { ...r.data } : { result: r.data }
        // M10-3(G11): 스냅숏 첫 줄 머리말 — 탭 id·작업 공간·탭 수(따로 tab list 를 부르지 않게). 아래 out(관문)을 지나 나간다.
        if (view[0] === 'snapshot' && typeof data.snapshot === 'string') data.snapshot = `${snapshotHeader(id)}\n${data.snapshot}`
        if (receipt) data.receipt = receipt
        const __o = await out(data)
        return { ok: true, data: __o, tab: id }
      }
      return Promise.race([finish(), new Promise((resolve) => { const tm = setTimeout(() => resolve({ ok: false, code: 'command_timeout', error: DEADLINE_MSG, tab: id }), Math.max(0, t0 + commandBudgetMs + FINISH_GRACE_MS - Date.now())); tm.unref?.() })])
    }
    return { ok: false, code: 'usage', error: `모르는 요청입니다: ${op}` }
  }
  // 마지막 거름망(M7-1): 어떤 길로 나가든(run·탭 목록·사람 차례·오류·영수증) 쿠키 값과 로그인 표 꼴 값을 가린다.
  // 쿠키 값은 모든 탭이 닿는 것을 모아 본다(한 탭의 값이 다른 탭 답에 섞여 나오는 경우까지).
  const failShape = failShapeWith(tabs, maskAll)
  const notReadySince = new Map() // 탭 id → not_ready 를 처음 낸 때
  const notReadyHintMs = () => { const n = Number(process.env.MAB_NOT_READY_HINT_MS); return Number.isFinite(n) && n >= 0 && process.env.MAB_NOT_READY_HINT_MS ? n : 5000 }
  const tabOpenFailed = (e) => ({ ok: false, code: 'tab_open_failed', error: `탭을 열지 못해 만든 것을 모두 치웠습니다(${oneLine(String(e?.message ?? e)).slice(0, 120)}). 같은 명령을 다시 하세요` })
  // M12-4(G39): 상주 실행이 보내는 요청의 묶기 검사. 앱이 직접 판정한다(엄격 감지는 strictOf·localStrict 를 부르기만).
  // 묶인 작업 공간 밖 탭·작업 공간, 목록 밖 요청은 거절하고, 묶인 탭이 로그인한 탭이 되면 그 뒤 호출은 모두 거절한다.
  const BIND_OPS = new Set(['run', 'wait-human', 'handoff', 'takeover', 'tab-create', 'tab-list', 'space-list', 'tab-close', 'tab-show', 'tab-release', 'tab-adopt', 'space-finish'])
  const bindCheck = (req) => {
    const b = req.bind
    const fail = (code, error, tab) => ({ ok: false, code, error, ...(tab ? { tab } : {}) })
    if (typeof b !== 'string' || !spaces.get(b)) return fail('bind_outside', '묶인 작업 공간이 없습니다(끝났거나 앱이 다시 떴음). 상주 실행을 끄고(mab js --stop <이름>) 새로 시작하세요')
    if (!BIND_OPS.has(req.op)) return fail('bind_outside', '묶인 상주 실행에서는 쓸 수 없는 요청입니다')
    if (req.op === 'tab-list' || req.op === 'space-list') return null
    if (req.op === 'tab-create' || req.op === 'space-finish' || req.op === 'tab-adopt') {
      if (req.space !== b) return fail('bind_outside', `묶인 작업 공간(${b}) 밖에는 닿을 수 없습니다`)
      if (req.op !== 'tab-adopt') return null
    }
    const id = typeof req.tab === 'string' ? req.tab.trim() : ''
    if (!id) return null // 탭 없는 요청은 안쪽이 거절한다
    const t = tabs.get?.(id)
    if (!t) return null
    if (req.op !== 'tab-adopt' && t.space !== b) return fail('bind_outside', `탭 ${id} 는 묶인 작업 공간(${b}) 밖입니다`, id)
    if (tabs.strictOf?.(id) || localStrict.has(id)) return fail('strict_tab', `탭 ${id} 는 로그인한 탭이라 상주 실행이 더 닿지 못합니다. 상주 실행을 끄고(mab js --stop <이름>) 사람 차례로 두세요`, id)
    return null
  }
  return async function handle(req) {
    if (req && req.bind !== undefined) {
      const refused = bindCheck(req)
      if (refused) return refused
    }
    // M12-2: 그 작업 공간이나 그 탭에 닿는 명령이 도는 동안 작업 공간은 살아 있고, 시작·끝 때 마지막 활동을 갱신한다.
    const t = typeof req?.tab === 'string' ? tabs.get?.(req.tab.trim()) : null
    const ends = [...new Set([req?.space, req?.into, t?.space].filter((x) => typeof x === 'string'))].map((x) => spaces.begin(x))
    let res
    try {
      res = await failShape(await cmdAls.run({ n: ++cmdSeq, action: ACTIONS.has(req?.args?.[0]) }, () => inner(req)))
    } finally {
      for (const e of ends) e()
    }
    const gated = await gate(res, { id: typeof req?.tab === 'string' ? req.tab.trim() : null })
    // 동작 설명: 성공한 동작 명령만, 그 탭이 (그사이) 로그인한 탭·사람 차례가 되지 않았을 때만 띄운다. 글은 관문을 지난 뒤에만 보낸다.
    if (res?.ok && req?.op === 'run' && typeof req.label === 'string' && req.label.trim() && LABEL_CMDS.has(req.args?.[0]) && typeof req.tab === 'string') {
      const id = req.tab.trim()
      const blocked = () => !!tabs.strictOf?.(id) || !!tabs.humanTurnOf?.(id) || localStrict.has(id)
      if (!blocked()) {
        const text = await gate(clipMark(oneLine(req.label), LABEL_MAX), { id, endpoint: tabs.endpointOf?.(id), secrets: tabs.lastSecretsOf?.(id) ?? [], fresh: true })
        if (blocked()) return gated // M12-8 must 4: 마지막 관문을 기다리는 사이 엄격·사람 차례가 됐으면 내보내지 않는다
        lastLabel = { tab: id, text, at: Date.now() }
        try { tabs.emit?.('label', { id, text }) } catch {}
      }
    }
    return gated
  }
}

// 앱(main.mjs)이 쓰는 핸들러: 진짜 탭 관리자와 함께 돌므로 탐침 함수가 없는 탭은 로그인한 탭이다(D-18 정의 4, 조정자 조건 1).
export const createAppHandler = (opts) => createHandler({ ...opts, realTabs: true })
