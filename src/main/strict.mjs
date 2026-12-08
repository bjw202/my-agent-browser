// 로그인한 탭 엄격 모드(D-18)의 분류표와 판정. 운영체제를 모르는 층이다.
// 엔진 agent-browser 0.43.0 의 도움말(주 도움말 + 명령별 `--help`)에 나온 모든 명령·하위 명령·옵션을 세 칸으로 나눈다.
//   allow  — 로그인한 탭에서도 엔진에 닿는다(허용 목록: D-18 "로그인한 탭에서 통과하는 것")
//   strict — 로그인한 탭에서는 거절(strict_tab), 로그인 안 한 탭에서는 지금처럼 통과
//   all    — 모든 탭에서 거절(브라우저 전체의 쿠키·저장소·자격 증명을 내보내거나 엔진이 로그인하는 길)
// 표에 없는 명령(첫 낱말)은 모든 탭에서 거절, 표에 없는 옵션은 로그인한 탭에서 거절한다. 엔진 판을 올리면 tests/m7-8-strict-tab.test.mjs 가 도움말과 다시 견준다.
// 도움말에 없는 별칭(navigate·goto·window 처럼 명령별 --help 로만 보이는 것)도 아래에 적는다.

const A = 'allow'
const S = 'strict'
const X = 'all'
const RANK = { allow: 0, strict: 1, all: 2 }

// 명령 → { t: 이 명령 자체(하위 명령 없이)의 칸, subs: 하위 명령별 칸, subDefault: 표에 없는 하위 명령의 칸, opts: 이 명령 자기 옵션(칸 allow),
//   strictOpts: 이 명령 도움말에 나오지만 로그인한 탭에서는 거절하는 옵션(classify 는 표에 없는 옵션과 똑같이 strict 로 친다. 도움말 대조가 명령별로 보도록 이름만 적는다) }
// 옵션은 명령별로 대조한다(tests/m7-8-strict-tab.test.mjs 분류표 대조): 그 명령 도움말의 옵션은 그 명령 칸(opts·strictOpts)에, 칸의 옵션은 그 명령 도움말에 있어야 한다.
// 겹친 이름 --state: wait 의 선택자 기다리기 옵션(--state visible|hidden|attached|detached)과 엔진 공통 인증 상태 옵션(--state <path>)이 같은 이름이다. 구분하지 않고 공통 옵션 칸(all)이 이긴다 → wait ... --state 는 모든 탭에서 거절(거절 쪽으로만 겹침을 푼다).
export const COMMANDS = {
  // 이동
  open: { t: A, opts: [], strictOpts: ['--frame'] },
  navigate: { t: A, opts: [], strictOpts: ['--frame'] }, // open 의 별칭(명령별 도움말로만 보임)
  goto: { t: A, opts: [], strictOpts: ['--frame'] }, // open 의 별칭
  back: { t: A }, forward: { t: A }, reload: { t: A },
  // 동작
  click: { t: A, opts: ['--new-tab', '--human'] }, dblclick: { t: A }, hover: { t: A }, focus: { t: A },
  check: { t: A }, uncheck: { t: A }, select: { t: A },
  fill: { t: A }, type: { t: A, opts: ['--delay'], strictOpts: ['--clear'] }, press: { t: A }, key: { t: A }, // key 는 press 의 별칭
  // 글자 입력의 한 가족(press 와 같은 앱 검사를 받는다: 초점이 비밀번호 칸이면 secret_input). 잠긴 시험 tests/secret-mask 가 비밀번호 칸이 있는 탭에서 keyboard type 이 통과함을 기대한다.
  keyboard: { t: S, subs: { type: A, inserttext: A }, subDefault: S },
  keydown: { t: A }, keyup: { t: A },
  scroll: { t: A, opts: ['-s', '--selector'] }, scrollintoview: { t: A },
  upload: { t: A }, download: { t: A },
  wait: { t: A, opts: ['--url', '--load', '--text', '--timeout', '--state', '--fn', '--download'] }, // --fn(strict)·--download(all)는 classify 가 따로 거절
  frame: { t: A }, // 프레임 선택자 바꾸기(snapshot 의 ref 로 프레임 안을 누르는 길의 짝)
  dialog: { t: A, subs: { status: A, accept: A, dismiss: A }, subDefault: S },
  // 읽기
  snapshot: { t: A, opts: ['-i', '--interactive', '-u', '--urls', '-c', '--compact', '-d', '--depth', '-s', '--selector', '--delta', '--full'] },
  screenshot: { t: A, opts: ['--full', '-f', '--if-changed', '--threshold', '--annotate', '--screenshot-dir', '--screenshot-quality', '--screenshot-format'] },
  get: { t: S, subs: { text: A, title: A, url: A, count: A, box: A, value: A, html: S, attr: S, styles: S, 'cdp-url': X }, subDefault: S },
  find: { t: S, opts: ['--name', '--exact'] }, // 아래 FIND_* 로 따로 가른다
  // 그 밖(로그인한 탭에서는 거절)
  is: { t: S, subs: { visible: S, enabled: S, checked: S }, subDefault: S },
  eval: { t: S, opts: ['-b', '--base64', '--stdin'] },
  read: { t: S, opts: ['--raw', '--require-md', '--llms', '--outline', '--filter', '--timeout'] },
  pdf: { t: S },
  drag: { t: S, opts: ['--human'] },
  mouse: { t: S, subs: { move: S, down: S, up: S, wheel: S }, subDefault: S, opts: ['--duration', '--steps', '--human', '--seed'] },
  set: { t: S, subs: { viewport: S, device: S, geo: S, offline: S, media: S, headers: X, credentials: X }, subDefault: S },
  network: { t: S, subs: { route: S, unroute: S, requests: S, request: S, har: X }, subDefault: S, opts: ['--abort', '--body', '--allow-origin', '--resource-type', '--clear', '--filter', '--type', '--method', '--status', '--content'] },
  cookies: { t: S, subs: { get: S, set: S, clear: S }, subDefault: S, opts: ['--url', '--domain', '--path', '--http-only', '--httpOnly', '--secure', '--same-site', '--sameSite', '--expires', '--curl'] },
  storage: { t: S, subs: { local: S, session: S }, subDefault: S },
  state: { t: X, subs: { save: X, show: X, load: X, list: S, rename: S, clear: S, clean: S }, subDefault: X, opts: ['--all', '--older-than'] },
  diff: { t: S, subs: { snapshot: S, screenshot: S, url: S }, subDefault: S, opts: ['--baseline', '-b', '--selector', '-s', '--compact', '-c', '--depth', '-d', '--output', '-o', '--threshold', '-t', '--full', '--screenshot', '--wait-until'] },
  trace: { t: S, subs: { start: S, stop: S }, subDefault: S },
  profiler: { t: S, subs: { start: S, stop: S }, subDefault: S, opts: ['--categories'] },
  record: { t: S, subs: { start: S, stop: S, restart: S }, subDefault: S, opts: ['--fps', '--cursor', '--contact-sheet', '--contact-sheet-threshold', '--force-device-scale-factor'] },
  console: { t: S, opts: ['--clear'] }, errors: { t: S, opts: ['--clear'] },
  highlight: { t: S },
  clipboard: { t: S, subs: { read: S, write: S, copy: S, paste: S }, subDefault: S },
  webmcp: { t: S, subs: { list: S, invoke: S, result: S, cancel: S }, subDefault: S, opts: ['--frame', '--params', '--detach', '--timeout'] },
  flow: { t: S, subs: { steps: S, save: S, run: S, list: S }, subDefault: S, opts: ['--from', '--to', '--param', '--output', '--description', '--timeout', '--where', '--fields', '--limit', '--origin', '--allow-write'] },
  react: { t: S, subs: { tree: S, inspect: S, renders: S, suspense: S }, subDefault: S, opts: ['--only-dynamic'] },
  vitals: { t: S }, a11y: { t: S, opts: ['--tags', '--selector'], strictOpts: ['-s'] },
  pushstate: { t: S }, removeinitscript: { t: S },
  confirm: { t: S }, deny: { t: S },
  skills: { t: S, subs: { list: S, get: S, path: S }, subDefault: S, opts: ['--full', '--ref'], strictOpts: ['--all'] },
  plugin: { t: S, subs: { list: S, show: S, add: X, run: X }, subDefault: X, opts: ['--project', '--capability', '--no-manifest', '--payload'], strictOpts: ['--name'] },
  doctor: { t: S, opts: ['--fix', '--offline', '--quick'] },
  close: { t: S, opts: ['--all'] },
  // 모든 탭에서 거절(자격 증명·상태 내보내기·다른 브라우저에 붙기·화면 밖 열기 따위)
  auth: { t: X, subs: { save: X, login: X, list: X, show: X, delete: X }, subDefault: X, opts: ['--url', '--username', '--password', '--password-stdin', '--no-navigate', '--credential-provider', '--item', '--username-selector', '--password-selector', '--submit-selector'] },
  batch: { t: X, opts: ['--bail', '--omit-command'], strictOpts: ['-i'] },
  connect: { t: X, opts: ['--remote-debugging-port'] }, stream: { t: X, subs: { enable: X, disable: X, status: X }, subDefault: X, opts: ['--port'] },
  dashboard: { t: X, subs: { start: X, stop: X }, subDefault: X, opts: ['--port', '--allowed-origins'] },
  session: { t: X, opts: ['--scope', '--prefix'] }, mcp: { t: X, opts: ['--tools'] }, chat: { t: X, strictOpts: ['--frame'] },
  install: { t: X, opts: ['--with-deps'], strictOpts: ['-d'] }, upgrade: { t: X },
  profiles: { t: X }, inspect: { t: X }, tab: { t: X, opts: ['--label'], strictOpts: ['--new-tab'] }, window: { t: X, subs: { new: X }, subDefault: X },
}

// find: 어떤 찾는 법이든 그 동작이 아래 목록이면 허용(비밀번호 칸 입력은 앱의 다른 검사가 거절)
export const FIND_LOCATORS = ['role', 'text', 'label', 'placeholder', 'alt', 'title', 'testid', 'first', 'last', 'nth']
export const FIND_ACTIONS = ['click', 'dblclick', 'fill', 'type', 'check', 'uncheck', 'hover', 'focus', 'text']

// 엔진 공통 옵션(주 도움말 Authentication·Options 절 전부). 칸: all = 모든 탭 거절, allow = 로그인한 탭에서도 통과, strict = 로그인한 탭에서 거절.
export const GLOBAL_OPTIONS = {
  '--profile': X, '--restore': X, '--restore-save': X, '--restore-check-url': X, '--restore-check-text': X, '--restore-check-fn': X, '--session-name': X,
  '--state': X, '--auto-connect': X, '--no-auto-connect': X, '--headers': X, '--cdp-headers': X, '--cdp': X, '--session': X, '--namespace': X,
  '--executable-path': X, '--extension': X, '--init-script': X, '--enable': X, '--args': X, '--proxy': X, '--proxy-bypass': X, '--allow-file-access': X,
  '-p': X, '--provider': X, '--device': X, '--engine': X, '--config': X, '--capture': X, '--headed': X,
  '--json': A, '--timeout': A, '--annotate': A, '--max-output': A, '--content-boundaries': A, '--screenshot-dir': A, '--screenshot-quality': A, '--screenshot-format': A,
  '--user-agent': S, '--ignore-https-errors': S, '--ca-cert': S, '--no-ca-cert': S, '--use-system-ca': S, '--hide-scrollbars': S, '--webgpu': S, '--no-webmcp': S,
  '--color-scheme': S, '--download-path': S, '--input-mode': S, '--pin-tab': S, '--no-pin-tab': S, '--allowed-domains': S, '--action-policy': S, '--confirm-actions': S,
  '--confirm-interactive': S, '--idle-timeout': S, '--no-auto-dialog': S, '--relaunch': S, '--model': S, '-v': S, '--verbose': S, '-q': S, '--quiet': S, '--debug': S,
  '--version': S, '-V': S, '--help': S, '-h': S,
}
// 표에 있는 모든 옵션 이름(분류표 대조 시험이 쓴다). --timeout 은 여러 명령 도움말에 나오는 공통 옵션이라 여기에 둔다.
export const ALL_KNOWN_OPTIONS = () => {
  const set = new Set(Object.keys(GLOBAL_OPTIONS))
  for (const c of Object.values(COMMANDS)) for (const o of [...(c.opts ?? []), ...(c.strictOpts ?? [])]) set.add(o)
  return set
}

const optionName = (tok) => {
  const t = String(tok)
  const m = /^(--?[A-Za-z][\w-]*)(=|$)/.exec(t)
  return m ? m[1] : null
}

// 판정: { tier: 'allow'|'strict'|'all'|'unknown', why }. raw 는 엔진에 보낼 인자 전체, view 는 공통 옵션을 뺀 명령과 위치 인자.
export function classify(raw, view) {
  let tier = A
  let why = ''
  const bump = (t, w) => {
    if (RANK[t] > RANK[tier]) {
      tier = t
      why = w
    }
  }
  const cmd = String(view[0] ?? '')
  const spec = Object.hasOwn(COMMANDS, cmd) ? COMMANDS[cmd] : null
  if (!spec) return { tier: 'unknown', why: cmd }
  // 옵션: 자기 이름이 어느 칸인지(공통 옵션표 → 명령 자기 옵션 → 모름=strict)
  for (const tok of raw.slice(1)) {
    const name = optionName(tok)
    if (!name) continue
    if (Object.hasOwn(GLOBAL_OPTIONS, name)) bump(GLOBAL_OPTIONS[name], name)
    else if (spec.opts?.includes(name)) {
      if (name === '--curl') bump(X, name)
    } else bump(S, name)
  }
  // 명령·하위 명령
  const sub = view[1]
  if (cmd === 'find') {
    if (!FIND_LOCATORS.includes(String(sub))) bump(S, `find ${sub}`)
    else {
      // 동작은 찾는 값 뒤 위치 인자(옵션 --name 의 값은 위치 인자에서 빠진다)
      const rest = []
      for (let i = sub === 'nth' ? 4 : 3; i < view.length; i++) rest.push(view[i])
      const action = rest[0]
      if (action !== undefined && !FIND_ACTIONS.includes(String(action))) bump(S, `find … ${action}`)
    }
  } else if (spec.subs) {
    const t = Object.hasOwn(spec.subs, String(sub)) ? spec.subs[sub] : sub === undefined ? spec.t : spec.subDefault ?? S
    bump(t, sub === undefined ? cmd : `${cmd} ${sub}`)
  } else bump(spec.t, cmd)
  if (cmd === 'wait' && raw.some((a) => a === '--fn' || String(a).startsWith('--fn='))) bump(S, 'wait --fn')
  if (cmd === 'wait' && raw.includes('--download')) bump(X, 'wait --download')
  if (cmd === 'cookies' && sub === 'set' && raw.some((a) => a === '--curl' || String(a).startsWith('--curl='))) bump(X, 'cookies set --curl')
  return { tier, why }
}

export const strictMessage = (why) => {
  const w = String(why ?? '').slice(0, 40)
  return `로그인한 탭에서는 ${w ? `"${w}" 를 ` : ''}쓰지 않습니다(비밀이 새지 않게 앱이 막습니다). 읽기는 mab --tab <id> snapshot 과 get text·title·url·count 로, 일은 click·fill·press·select·find·wait·open 같은 동작 명령으로 하세요. 쓸 수 있는 명령: mab skill`
}
export const unknownMessage = (cmd) => `모르는 명령입니다: ${String(cmd).slice(0, 40)} (쓰는 법: mab skill)`
export const allTabsMessage = (why) =>
  `${String(why ?? '').slice(0, 40)} 는 모든 탭에서 쓰지 않습니다(쿠키·저장소·자격 증명을 내보내거나 엔진이 로그인하는 길입니다). 로그인은 사람이 앱 창에서 하고, 에이전트는 snapshot 과 get 으로 읽으세요`

// 표 크기(보고·시험용): 명령 수, 하위 명령 수, 옵션 수와 칸별 수
export function tableSize() {
  const count = { commands: 0, subs: 0, options: 0, byTier: { allow: 0, strict: 0, all: 0 }, optionsByTier: { allow: 0, strict: 0, all: 0 } }
  for (const [, c] of Object.entries(COMMANDS)) {
    count.commands++
    count.byTier[c.t]++
    for (const t of Object.values(c.subs ?? {})) {
      count.subs++
      count.byTier[t]++
    }
  }
  for (const [, t] of Object.entries(GLOBAL_OPTIONS)) {
    count.options++
    count.optionsByTier[t]++
  }
  for (const c of Object.values(COMMANDS)) for (const o of c.opts ?? []) if (!(o in GLOBAL_OPTIONS)) {
    count.options++
    count.optionsByTier[o === '--curl' ? X : A]++
  }
  return count
}
