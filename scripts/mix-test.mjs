// S2 자동 확인: 앱을 띄운 채 `node scripts/mix-test.mjs [--rounds 20]` → 마지막 줄 "섞임 0".
// 작업자 A(quotes 탭 + 자기 양식 탭)와 B(books 탭 + 자기 양식 탭)가 동시에, 에이전트처럼 명령마다 mab 를 새로 불러
// 제목 읽기·누르기·주소 읽기·칸 채우고 다시 읽기를 되풀이한다. 남의 값이 보이면 "섞임" 하나. 양식은 제출하지 않는다.
// 판정 보고 2절의 관찰(--page 없이 읽어 남의 탭 제목을 받음)도 재현한다: --tab 없이 내린 명령은 거절(종료 코드 2)되어야 한다.
import { execFile } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { engineBinary } from '../src/main/engine.mjs'
import { engineSocketDir } from '../src/main/paths.mjs'

// 이름이 *-test.mjs 라 `node --test` 가 시험 파일로 집어 든다. 이 스크립트는 떠 있는 앱이 필요한 무거운 확인이라 그때는 건너뛴다.
if (process.env.NODE_TEST_CONTEXT) {
  console.log('# 건너뜀: 앱이 필요한 확인입니다. node scripts/mix-test.mjs 로 직접 돌리세요')
  process.exit(0)
}

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const MAB = path.join(ROOT, 'bin', 'mab.mjs')
const at = process.argv.indexOf('--rounds')
const ROUNDS = at > 0 ? Number(process.argv[at + 1]) || 20 : 20
const FORM = 'https://httpbin.org/forms/post'
const NEED_TAB_LINE = 'mab: 어느 탭인지 --tab <id>로 적으세요 (열린 탭 보기: mab tab list)'

// 명령 하나 = mab 프로세스 하나. 종료 코드와 출력을 그대로 돌려준다(실패도 값으로).
function mabRaw(session, args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [MAB, '--session', session, ...args], { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      let data = null
      try {
        data = JSON.parse(stdout)
      } catch {}
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, data, stderr: String(stderr).trim() })
    })
  })
}

async function mab(session, args) {
  const r = await mabRaw(session, args)
  if (r.code !== 0) throw new Error(`${args.join(' ')} → ${r.stderr || `종료 코드 ${r.code}`}`)
  return r.data
}

const WORKERS = [
  {
    name: 'A',
    home: 'https://quotes.toscrape.com/',
    host: 'quotes.toscrape.com',
    title: 'Quotes to Scrape',
    link: 'li.next a',
    path: '/page/2/'
  },
  {
    name: 'B',
    home: 'https://books.toscrape.com/',
    host: 'books.toscrape.com',
    title: 'All products | Books to Scrape - Sandbox',
    link: 'a[href="catalogue/category/books/travel_2/index.html"]',
    path: '/catalogue/category/books/travel_2/index.html'
  }
]

const made = []
const mixes = []
const fails = []

async function worker(w) {
  const session = `mix-${w.name}-${process.pid}`
  const main = (await mab(session, ['tab', 'create', '--url', w.home])).id
  made.push(main)
  const form = (await mab(session, ['tab', 'create', '--url', FORM])).id
  made.push(form)
  const mix = (round, what, saw) => mixes.push(`${w.name} ${round}회 ${what}: ${saw}`)
  try {
    await mab(session, ['--tab', form, 'wait', 'input[name=custname]'])
    for (let i = 1; i <= ROUNDS; i++) {
      try {
        // 자기 값을 먼저 넣고, 쪽 넘기기를 한 뒤에 다시 읽는다(그 사이 남이 이 칸에 쓰면 섞임으로 잡히게 틈을 넓힌다)
        const mine = `${w.name}-${i}-${process.pid}`
        await mab(session, ['--tab', form, 'fill', 'input[name=custname]', mine])
        await mab(session, ['--tab', main, 'open', w.home])
        const t = await mab(session, ['--tab', main, 'get', 'title'])
        if (t?.title !== w.title) mix(i, '제목', t?.title)
        await mab(session, ['--tab', main, 'click', w.link])
        await mab(session, ['--tab', main, 'wait', '--fn', `location.pathname === '${w.path}' && document.readyState === 'complete'`])
        const u = await mab(session, ['--tab', main, 'get', 'url'])
        const url = new URL(u?.url ?? 'about:blank')
        if (url.host !== w.host || url.pathname !== w.path) mix(i, '누른 뒤 주소', u?.url)
        const v = await mab(session, ['--tab', form, 'get', 'value', 'input[name=custname]'])
        const got = v?.value ?? v?.text ?? v
        if (got !== mine) mix(i, '칸 값', JSON.stringify(got))
        // --tab 없이 내린 명령: 거절되어야 하고, 남의 탭 제목이 나오면 섞임
        const bare = await mabRaw(session, ['get', 'title'])
        if (bare.code === 0) mix(i, '--tab 없는 명령이 돌았음', JSON.stringify(bare.data))
        else if (bare.code !== 2 || bare.stderr !== NEED_TAB_LINE) fails.push(`${w.name} ${i}회 거절 문구 다름: 종료 ${bare.code} ${bare.stderr}`)
      } catch (e) {
        fails.push(`${w.name} ${i}회 ${e.message.split('\n')[0]}`)
      }
    }
  } finally {
    await mabRaw(session, ['tab', 'close', main])
    await mabRaw(session, ['tab', 'close', form])
  }
}

function liveSessions() {
  return new Promise((resolve) => {
    execFile(engineBinary(), ['session', 'list', '--json'], { env: { ...process.env, AGENT_BROWSER_SOCKET_DIR: engineSocketDir() } }, (_e, out) => {
      try {
        resolve(JSON.parse(out).data.sessions ?? [])
      } catch {
        resolve([])
      }
    })
  })
}

const up = await mabRaw('mix', ['tab', 'list'])
if (up.code !== 0) {
  console.error(up.stderr)
  process.exit(3)
}
const started = Date.now()
const results = await Promise.allSettled(WORKERS.map(worker))
for (const r of results) if (r.status === 'rejected') fails.push(`작업자 시작 실패: ${r.reason?.message}`)
await new Promise((r) => setTimeout(r, 500)) // 데몬은 close 답 뒤 ~100ms 안에 끝난다
const left = (await liveSessions()).filter((s) => made.some((id) => s.endsWith(`-${id}`)))
for (const m of mixes) console.log(`섞임: ${m}`)
for (const f of fails) console.log(`실패: ${f}`)
console.log(`작업자 2 × ${ROUNDS}회, ${((Date.now() - started) / 1000).toFixed(1)}초, 실패 ${fails.length}, 남은 데몬 ${left.length}`)
console.log(`섞임 ${mixes.length}`)
process.exitCode = mixes.length === 0 && fails.length === 0 && left.length === 0 ? 0 : 1
