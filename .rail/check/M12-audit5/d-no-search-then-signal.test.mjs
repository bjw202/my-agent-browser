// M12 감사5 D (must 3 의 tests 쪽 지킴): 이름·ps 로 찾은 뒤 숫자 pid·그룹에 신호를 보내는 마무리가 다시 생기지 않게 한다.
// 이 시험은 "글 검색 시험"이다: 실행하지 않고 파일 글만 정규식으로 본다(우회 꼴은 잡지 못함 — 사람 리뷰가 맡음).
// 판별: (ps·pgrep 를 부르거나 `.pid` 파일·기록 파일에서 pid 를 읽는 글) 그리고 (0 이 아닌 신호로 process.kill 을 부르거나 kill·pkill·killall 을 실행하는 글).
// 기대: tests/·checks/·scripts/·bin/·src/ 에서 걸리는 파일은 정확히 `src/main/engine.mjs` 하나.
//   그 예외는 must 1(killDaemon 이 ps 로 찾은 pid 에 신호)이며 주인 결정 대기라 지금은 허용한다. 고쳐지면 이 목록을 빈 목록으로 바꾼다.
// 대조: 이 폴더 안에 일부러 만든 표본(ps + process.kill(p, 'SIGTERM'))을 같은 판별 함수에 넣으면 걸린다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.resolve(import.meta.dirname, '../../..')
const here = import.meta.dirname

const SEARCH = [/\b(?:ps|pgrep)\b['"`,\s]*(?:-|\[|e|a|aux|ww|eww)/, /(?:execFile|exec|spawn)(?:Sync)?\(\s*['"`](?:ps|pgrep)['"`]/, /['"`](?:ps|pgrep)['"`]\s*,\s*\[/, /\bpgrep\b/, /\.pid['"`]/, /pidfile|pid-file|readPid/i]
const SIGNAL = [/process\.kill\(\s*[^,)]+,\s*(?![\s0]*\))[^\s)][^)]*\)/, /(?:execFile|exec|spawn)(?:Sync)?\(\s*['"`](?:kill|pkill|killall)['"`]/, /['"`](?:pkill|killall)['"`]/, /\b(?:pkill|killall)\s+-?\w/]

export function searchesThenSignals(text) {
  return SEARCH.some((re) => re.test(text)) && SIGNAL.some((re) => re.test(text))
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(mjs|js)$/.test(e.name)) out.push(p)
  }
  return out
}

test('D 걸리는 파일은 정확히 src/main/engine.mjs 하나(must 1, 주인 결정 대기)', () => {
  const hits = []
  for (const d of ['tests', 'checks', 'scripts', 'bin', 'src']) {
    for (const f of walk(path.join(root, d))) {
      if (searchesThenSignals(fs.readFileSync(f, 'utf8'))) hits.push(path.relative(root, f))
    }
  }
  assert.deepEqual(hits.sort(), ['src/main/engine.mjs'])
})

test('D 대조: 표본(ps + process.kill(p, SIGTERM))은 걸린다', () => {
  const sample = path.join(here, 'sample-search-then-signal.txt')
  const text = "import { execFileSync } from 'node:child_process'\nconst out = execFileSync('ps', ['-e']).toString()\nconst p = Number(out.split(' ')[0])\nprocess.kill(p, 'SIGTERM')\n"
  fs.writeFileSync(sample, text)
  try { assert.equal(searchesThenSignals(fs.readFileSync(sample, 'utf8')), true) } finally { fs.rmSync(sample, { force: true }) }
})

test('D 대조: 신호 0(살아 있나 확인)과 ps 없는 kill 은 안 걸린다', () => {
  assert.equal(searchesThenSignals("execFileSync('ps', ['-e']); process.kill(p, 0)"), false)
  assert.equal(searchesThenSignals("process.kill(child.pid, 'SIGTERM')"), false)
})
