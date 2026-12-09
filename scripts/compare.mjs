// S4 자동 확인: 앱을 띄운 채 `node scripts/compare.mjs --runs 3` → T1~T11 을 mab 와 ego-lite 로 같은 순서로 돌려
// 과제마다 성공 수·호출 수·읽은 바이트·걸린 시간을 견준다. 두 도구의 과제 스크립트는 scripts/compare/<도구>/Tn.js 에 나란히 있다.
// 세는 법(기획서 S4 "말"): 호출 = 셸 명령 한 번(과제 스크립트 + 따로 내는 끝내기), 바이트 = 표준 출력 + 표준 오류.
// ego-lite 는 공개 연습 사이트만, 새 작업 공간에서 하고 끝나면 finish({ keep: [] }) 로 닫는다.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bookRowsFromHtml, checkBook, checkEditClick, editRefsInOrder, expandOnly } from './tasks.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIR = path.join(ROOT, 'scripts', 'compare')
const arg = (name, dflt) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : dflt)
const runs = Number(arg('--runs', 1)) || 1
const tools = arg('--tools', 'mab,ego').split(',')
const CHECK_NAMES = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T14', 'T15', 'T16']
let only = null
try {
  only = arg('--only', null) === null ? null : expandOnly(arg('--only', null))
} catch (e) {
  console.error(e.message)
  process.exit(2)
}
const TASKS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T14', 'T15', 'T16'].filter((t) => !only || only.includes(t))
// 고른 과제가 하나도 없거나 모르는 과제가 섞이면 0/0 성공으로 끝내지 않는다
// (M11-5) T18 은 흉내 사이트(127.0.0.1)를 쓰는 과제라 run-tasks 로만 돌린다. ego 쪽이 흉내 사이트를 열게 되기 전까지 compare 는 이 이름을 알되 돌리지 않는다.
const RUN_TASKS_ONLY = ['T18']
const unknown = (only ?? []).filter((t) => !CHECK_NAMES.includes(t) && !RUN_TASKS_ONLY.includes(t))
const skippedHere = (only ?? []).filter((t) => RUN_TASKS_ONLY.includes(t))
if (skippedHere.length) console.error(`${skippedHere.join(',')}: compare 는 돌리지 않음(run-tasks 로만, 흉내 사이트 과제)`)
if (!TASKS.length || unknown.length) {
  console.error(`--only 가 고른 과제가 없거나 모름(${unknown.join(',') || '빈 선택'})`)
  process.exit(2)
}

const CMD = {
  mab: (code) => [process.execPath, [path.join(ROOT, 'bin', 'mab.mjs'), 'js'], code],
  ego: (code) => ['ego-browser', ['nodejs'], code],
}

// 과제마다 정답 확인(마지막 JSON 줄)
const CHECK = {
  T1: (r) => r.title === 'Quotes to Scrape' && r.einstein && r.url.startsWith('https://quotes.toscrape.com/'),
  T2: (r) => r.h1 === 'Travel' && r.titles.length === 11,
  T3: (r) => r.n === 30,
  T4: (r) => r.a === 'Quotes to Scrape' && r.name === 'Kim Test' && r.tel === '010-0000-0000',
  T5: (r) => fs.readFileSync(r.path).subarray(0, 4).toString('hex') === '89504e47' && fs.statSync(r.path).size > 5000,
  T6: (r) => r.popup === 'New Window' && r.back === 'https://the-internet.herokuapp.com/windows',
  T7: (r) => JSON.stringify(r.results) === JSON.stringify(['You successfully clicked an alert', 'You clicked: Ok', 'You clicked: Cancel']),
  T8: (r) => r.size > 0 && fs.statSync(r.path).size === r.size,
  T9: (r) => r.name === 'upload.txt',
  T10: (r) => r.n === 32,
  // (M10-2) T14~T16: 판정은 쪽 값을 따로 읽어 견준다(T14 는 상세 쪽 html 을 fetch 해 tasks.mjs 의 checkBook 으로, T15 는 스크립트가 표 2 를 따로 정렬해 낸 firstOk, T16 은 주소와 선택자 꼴)
  T14: async (r) => /olio/.test(r.url ?? '') && checkBook({ UPC: r.upc, 'Price (excl. tax)': r.price, Availability: r.stock }, bookRowsFromHtml(await (await fetch(r.url)).text())) === null,
  T15: (r) => r.due === '$50.00' && r.firstOk === true,
  // T16: 스크립트가 적은 sel 문자열만 믿지 않는다. 쪽 html 에서 센 Iuvaret4 줄 번호의 edit 링크 ref 가 누른 ref 와 같고, 보낸 click 인자가 그 ref 하나뿐인지(줄 구조 + 보낸 명령 기록)
  T16: async (r) => {
    if (!String(r.url).endsWith('#edit') || !/^@\d*e?\d+$/.test(r.sel ?? '')) return false
    const html = await (await fetch('https://the-internet.herokuapp.com/challenging_dom')).text()
    const refs = r.editRefs ?? editRefsInOrder(r.snap ?? '')
    return checkEditClick({ html, editRefs: refs, clickedRef: String(r.sel).slice(1), sentClicks: r.sent ?? [] }) === null
  },
  T11: (r) => JSON.stringify(r.cells) === JSON.stringify(['LEFT', 'MIDDLE', 'RIGHT', 'BOTTOM']) && r.editor === 'mab 프레임 글',
}

function call(tool, code) {
  const [file, args, input] = CMD[tool](code)
  const t0 = performance.now()
  return new Promise((resolve) => {
    const c = execFile(file, args, { cwd: os.tmpdir(), timeout: 180_000, maxBuffer: 1 << 26 }, (e, stdout, stderr) =>
      resolve({ code: e ? (e.code ?? 1) : 0, stdout, stderr, bytes: Buffer.byteLength(stdout) + Buffer.byteLength(stderr), ms: performance.now() - t0 }))
    c.stdin.end(input)
  })
}

// 과제 앞에 있던 같은 이름 작업 공간은 정리에서 빼야 한다(남의 일을 닫지 않게, Codex 리뷰): 앞뒤 id 를 견준다.
async function spaceIds(tool, task) {
  const code =
    tool === 'mab'
      ? `console.log(JSON.stringify((await spaces()).filter((s) => s.name === ${JSON.stringify(task)}).map((s) => s.id)))`
      : `console.log(JSON.stringify((await listTaskSpaces()).filter((s) => s.name === ${JSON.stringify(task)}).map((s) => s.id)))`
  const r = await call(tool, code)
  const ids = lastJson(`${r.stderr}\n${r.stdout}`)
  return Array.isArray(ids) ? ids : null
}

async function cleanup(tool, task, before) {
  const after = await spaceIds(tool, task)
  if (!before || !after) return // 앞뒤 목록을 못 읽으면 닫지 않는다(남는 편이 남의 것을 닫는 편보다 낫다)
  const fresh = after.filter((id) => !before.includes(id))
  if (!fresh.length) return
  const code =
    tool === 'mab'
      ? `for (const id of ${JSON.stringify(fresh)}) await (await space(id)).finish({ keep: [] })`
      : `for (const id of ${JSON.stringify(fresh)}) await (await taskSpace(id)).finish({ keep: [] })`
  await call(tool, code)
}

const lastJson = (s) => {
  for (const line of s.trim().split('\n').reverse()) {
    try {
      return JSON.parse(line)
    } catch {}
  }
  return null
}

async function runTask(tool, task, work) {
  const fill = (s) => s.replaceAll('__DIR__', work)
  const steps = []
  const before = await spaceIds(tool, task) // 세지 않음
  const main = await call(tool, fill(fs.readFileSync(path.join(DIR, tool, `${task}.js`), 'utf8')))
  steps.push(main)
  const out = lastJson(`${main.stderr}\n${main.stdout}`) // ego-browser 는 console.log 를 표준 오류로 낸다
  let ok = false
  try {
    ok = main.code === 0 && !!out && !!(await CHECK[task](out))
  } catch {}
  if (out?.space !== undefined) steps.push(await call(tool, fs.readFileSync(path.join(DIR, tool, 'finish.js'), 'utf8').replaceAll('__SPACE__', String(out.space))))
  if (out?.space === undefined) await cleanup(tool, task, before) // 실패로 작업 공간 id 를 못 받으면 이름으로 찾아 닫는다(세지 않음)
  if (!ok) console.error(`  ${tool} ${task} 실패: ${(main.stderr || main.stdout).trim().split('\n').slice(-2).join(' / ').slice(0, 300)}`)
  return { ok, calls: steps.length, bytes: steps.reduce((a, s) => a + s.bytes, 0), ms: steps.reduce((a, s) => a + s.ms, 0), slow: Math.max(...steps.map((s) => s.ms)) }
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'mab-compare-'))
fs.writeFileSync(path.join(work, 'upload.txt'), 'compare upload\n')
const rows = {} // rows[task][tool] = [{ok, calls, bytes, ms}]
for (let r = 1; r <= runs; r++) {
  for (const task of TASKS) {
    for (const tool of tools) {
      const res = await runTask(tool, task, work)
      ;((rows[task] ??= {})[tool] ??= []).push(res)
      console.log(`회차 ${r} ${task} ${tool} ${res.ok ? '성공' : '실패'} 호출 ${res.calls} 바이트 ${res.bytes} ${(res.ms / 1000).toFixed(2)}초`)
    }
  }
}

// 표: 과제마다 성공 수, 호출 수(최대), 바이트·시간(가운데 값), 가장 오래 걸린 호출 하나(모든 회차 중, 60초 멈춤 찾기 — docs/ego-study/twin-tasks.md 재는 법)
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
const lines = ['| 과제 | ' + tools.map((t) => `${t} 성공 | ${t} 호출 | ${t} 바이트 | ${t} 초 | ${t} 최장 호출`).join(' | ') + ' |', '|---|' + tools.map(() => '---|---|---|---|---').join('|') + '|']
const sum = Object.fromEntries(tools.map((t) => [t, { ok: 0, n: 0, calls: 0, bytes: 0, ms: 0, slow: 0 }]))
let callsLe = 0
for (const task of TASKS) {
  const cells = tools.map((t) => {
    const xs = rows[task][t]
    const s = sum[t]
    s.ok += xs.filter((x) => x.ok).length
    s.n += xs.length
    s.calls += Math.max(...xs.map((x) => x.calls))
    s.bytes += median(xs.map((x) => x.bytes))
    s.ms += median(xs.map((x) => x.ms))
    const slow = Math.max(...xs.map((x) => x.slow))
    s.slow = Math.max(s.slow, slow)
    return `${xs.filter((x) => x.ok).length}/${xs.length} | ${Math.max(...xs.map((x) => x.calls))} | ${median(xs.map((x) => x.bytes))} | ${(median(xs.map((x) => x.ms)) / 1000).toFixed(2)} | ${(slow / 1000).toFixed(2)}`
  })
  if (tools.includes('mab') && tools.includes('ego') && Math.max(...rows[task].mab.map((x) => x.calls)) <= Math.max(...rows[task].ego.map((x) => x.calls))) callsLe++
  lines.push(`| ${task} | ${cells.join(' | ')} |`)
}
lines.push(`| 합 | ${tools.map((t) => `${sum[t].ok}/${sum[t].n} | ${sum[t].calls} | ${sum[t].bytes} | ${(sum[t].ms / 1000).toFixed(2)} | ${(sum[t].slow / 1000).toFixed(2)}`).join(' | ')} |`)
console.log('\n' + lines.join('\n'))
if (tools.includes('mab') && tools.includes('ego')) {
  const ok = callsLe === TASKS.length && sum.mab.bytes <= sum.ego.bytes && sum.mab.ok === sum.mab.n
  console.log(`\n호출 mab ≤ ego 과제 ${callsLe}/${TASKS.length}, 바이트 합 mab ${sum.mab.bytes} ${sum.mab.bytes <= sum.ego.bytes ? '≤' : '>'} ego ${sum.ego.bytes}, mab 성공 ${sum.mab.ok}/${sum.mab.n}, ego 성공 ${sum.ego.ok}/${sum.ego.n}`)
  process.exitCode = ok ? 0 : 1
}
