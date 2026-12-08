// mab 명령줄: 앱 안 소켓 서버에 JSON 한 줄을 보내고 답을 찍는다. 다리 주소는 받지도 보내지도 않는다.
// 종료 코드: 0 성공, 1 명령 실패, 2 쓰는 법 잘못, 3 앱이 꺼져 있음.
import net from 'node:net'
import path from 'node:path'
import { NEED_TAB } from '../main/commands.mjs'
import { socketPath } from '../main/paths.mjs'

export const HELP = `mab — my-agent-browser 를 명령줄로 조종합니다 (앱을 먼저 npm start 로 띄우세요)

  mab tab list                         열린 탭 목록
  mab tab create [--url <주소>]         새 탭을 열고 탭 id 를 돌려줌 (적재 끝까지 기다림)
  mab tab close <id>                   탭 닫기 (그 탭 엔진 데몬도 닫힘)
  mab tab show <id>                    창에서 그 탭을 앞으로
  mab --tab <id> <명령...>              그 탭에 agent-browser 명령 실행 (--tab 없이는 거절)
      예) mab --tab t2 get title | snapshot -i | click "li.next a" | fill "#q" "글자"
          wait --load load | eval "document.title" | screenshot shot.png | open <주소>

  --session <이름>   탭을 만든 에이전트 이름(탭 줄에 표시). 환경 변수 MAB_SESSION 도 됨
  결과는 JSON 한 줄. 실패는 표준 오류에 한 줄과 종료 코드 1, 쓰는 법 잘못·거절(--tab 없음 등)은 2, 앱이 꺼져 있으면 3`

// 파일 경로를 받는 명령은 mab 를 부른 폴더 기준으로 바꾼다(앱은 다른 폴더에서 돈다).
const PATH_ARG = { screenshot: 1, pdf: 1, download: 2, upload: 2 }

export function parseArgs(argv, env = process.env) {
  const rest = []
  let tab = null
  let session = env.MAB_SESSION?.trim() || null
  let url = null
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
  const body = argv.slice(i)
  // 꼬리: 맨 끝의 "--tab <id>" / "--session <이름>" 쌍(에이전트가 뒤에 붙이는 버릇)
  let end = body.length
  for (;;) {
    if (end >= 2 && (body[end - 2] === '--tab' || body[end - 2] === '--session')) take(body[end - 2], body[end - 1]), (end -= 2)
    else if (end >= 1 && /^--(tab|session)=/.test(body[end - 1])) take(body[end - 1]), (end -= 1)
    else break
  }
  rest.push(...body.slice(0, end))
  if (rest.length === 0 && tab !== null) return { error: `탭 ${tab || ''} 에 보낼 명령을 적으세요 (예: mab --tab ${tab || 't1'} get title)` }
  if (rest.length === 0 || rest[0] === '--help' || rest[0] === '-h' || rest[0] === 'help') return { help: true }
  if (rest[0] === 'tab' && ['list', 'create', 'close', 'show'].includes(rest[1])) {
    const sub = rest[1]
    const more = rest.slice(2)
    if (sub === 'create') {
      for (let i = 0; i < more.length; i++) if (more[i] === '--url') url = more[++i]
      else if (!more[i].startsWith('--')) url = more[i]
      return { req: { op: 'tab-create', url, session } }
    }
    if (sub === 'list') return { req: { op: 'tab-list' } }
    const id = more.find((x) => !x.startsWith('--')) ?? tab
    if (!id) return { error: `어느 탭인지 적으세요: mab tab ${sub} <id> (열린 탭 보기: mab tab list)` }
    return { req: { op: `tab-${sub}`, tab: id } }
  }
  // D-03(A): 탭 명령에는 --tab 이 꼭 있어야 한다(앱 쪽도 같은 문구로 거절한다)
  if (!tab) return { error: NEED_TAB }
  const args = [...rest]
  const at = PATH_ARG[args[0]]
  if (at && args[at] && !args[at].startsWith('-')) args[at] = path.resolve(args[at])
  return { req: { op: 'run', tab, args, session, cwd: process.cwd() } }
}

export function send(req, { sock = socketPath(), timeoutMs = 120_000 } = {}) {
  return new Promise((resolve) => {
    const c = net.createConnection(sock)
    let buf = ''
    const timer = setTimeout(() => {
      c.destroy()
      resolve({ ok: false, error: `앱이 ${timeoutMs / 1000}초 안에 답하지 않았습니다` })
    }, timeoutMs)
    c.setEncoding('utf8')
    c.on('connect', () => c.write(JSON.stringify(req) + '\n'))
    c.on('data', (d) => (buf += d))
    c.on('end', () => {
      clearTimeout(timer)
      try {
        resolve(JSON.parse(buf))
      } catch {
        resolve({ ok: false, error: '앱의 답을 읽지 못했습니다' })
      }
    })
    c.on('error', (e) => {
      clearTimeout(timer)
      resolve({ ok: false, down: ['ENOENT', 'ECONNREFUSED'].includes(e.code), error: e.message })
    })
  })
}

export async function main(argv = process.argv.slice(2), { out = process.stdout, err = process.stderr } = {}) {
  const p = parseArgs(argv)
  if (p.help) return out.write(HELP + '\n'), 0
  if (p.error) return err.write(`mab: ${p.error}\n`), 2
  const res = await send(p.req)
  if (res.down) {
    err.write('mab: 앱이 꺼져 있습니다. my-agent-browser 폴더에서 `npm start` 로 앱을 띄운 뒤 다시 하세요.\n')
    return 3
  }
  if (!res.ok) {
    err.write(`mab: ${res.tab ? `[${res.tab}] ` : ''}${String(res.error ?? '알 수 없는 오류').split('\n')[0]}\n`)
    return res.code === 'usage' || res.code === 'need_tab' ? 2 : 1
  }
  out.write(JSON.stringify(res.data ?? null) + '\n')
  return 0
}
