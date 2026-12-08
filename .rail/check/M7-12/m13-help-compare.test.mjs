// M7-12 must 13: D-18 도움말 대조 시험(tests/m7-8-strict-tab.test.mjs 의 '분류표 대조')이 약하다.
//  (가) 명령별 `--help` 호출이 실패하면 빈 글로 삼키고 통과한다(읽기 실패가 시험 실패로 드러나지 않음).
//  (나) 옵션을 "그 명령의 분류"가 아니라 전체 옵션 이름 집합에 대조해, 이미 다른 명령에서 쓰는 옵션을 엉뚱한 명령에 더해도(또는 제 명령에서 빼도) 통과한다.
// 방법(돌연변이 시험): 제품·시험 파일을 임시 복사본에 옮겨 놓고 일부러 망가뜨린 뒤, 그 복사본에서 기존 대조 시험만 돌린다.
// 약속: 망가뜨린 복사본에서는 대조 시험이 실패(종료 코드 ≠ 0)해야 한다. 지금은 통과해 버리므로 아래 (가)(나)(다) 시험이 실패한다.
// 장면 점검 두 개: 안 망가뜨린 복사본은 통과하고, 지금 시험이 잡아내는 돌연변이(표에서 옵션 하나를 통째로 뺌)는 실제로 실패한다 → 복사·실행 장치가 제대로 도는 것이다.
// 제품 코드와 원본 시험은 건드리지 않는다. 엔진은 읽기 전용(--help)만 부르고 앱·데몬을 띄우지 않는다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const repo = path.resolve(import.meta.dirname, '../../..')
const TEST_FILE = 'tests/m7-8-strict-tab.test.mjs'

async function runCopy(label, mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `m712-13-${label}-`))
  try {
    fs.mkdirSync(path.join(dir, 'tests'))
    fs.cpSync(path.join(repo, 'src'), path.join(dir, 'src'), { recursive: true })
    fs.copyFileSync(path.join(repo, 'package.json'), path.join(dir, 'package.json'))
    fs.copyFileSync(path.join(repo, TEST_FILE), path.join(dir, TEST_FILE))
    fs.symlinkSync(path.join(repo, 'node_modules'), path.join(dir, 'node_modules'))
    const edit = (rel, from, to) => {
      const f = path.join(dir, rel)
      const t = fs.readFileSync(f, 'utf8')
      assert.ok(t.includes(from), `장면 점검: 복사본 ${rel} 에 바꿀 자리가 없다: ${from.slice(0, 60)}`)
      fs.writeFileSync(f, t.replace(from, to))
    }
    mutate?.({ dir, edit, real: repo })
    const env = { ...process.env }
    delete env.NODE_TEST_CONTEXT // 안쪽 node --test 가 바깥 실행기와 섞이지 않게
    const out = await new Promise((resolve) => {
      const p = spawn(process.execPath, ['--test', '--test-reporter=tap', '--test-name-pattern=분류표 대조', TEST_FILE], { cwd: dir, env })
      let text = ''
      p.stdout.on('data', (d) => (text += d))
      p.stderr.on('data', (d) => (text += d))
      p.on('close', (code) => resolve({ code, text }))
    })
    // 대조 시험 하나가 실제로 돌았는지(이름 무늬가 안 맞아 0개를 돌리고 통과한 것이 아님)
    assert.match(out.text, /# tests 1\b/, `장면 점검: 대조 시험이 1개 돌아야 한다: ${out.text.slice(-300)}`)
    return out
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
const why = (o) => (o.text.match(/error: '?([^\n]{0,160})/) ?? [])[1] ?? ''

test('장면 점검 ①: 안 망가뜨린 복사본에서는 대조 시험이 통과한다', async () => {
  const o = await runCopy('ok')
  assert.equal(o.code, 0, o.text.slice(-400))
})

test('장면 점검 ②: 표에서 옵션 하나(--new-tab, click 에만 있음)를 통째로 빼면 지금 시험도 실패한다(복사·실행 장치가 돈다)', async () => {
  const o = await runCopy('drop', ({ edit }) => edit('src/main/strict.mjs', "opts: ['--new-tab', '--human']", "opts: ['--human']"))
  assert.notEqual(o.code, 0, '지금 시험이 표에서 사라진 옵션도 못 잡음')
})

test('must 13 (가): 명령별 도움말 수집이 실패하면(cookies --help 가 비정상 종료) 대조 시험이 실패해야 한다', async () => {
  const o = await runCopy('collect', ({ dir, edit, real }) => {
    const wrap = path.join(dir, 'engine-wrap.sh')
    const bin = path.join(real, 'node_modules/@agent-browser/cli-darwin-arm64/bin/agent-browser')
    fs.writeFileSync(wrap, `#!/bin/sh\nif [ "$1" = cookies ] && [ "$2" = --help ]; then exit 1; fi\nexec ${JSON.stringify(bin)} "$@"\n`, { mode: 0o755 })
    edit('src/main/engine.mjs', "return path.join(path.dirname(pkg), 'bin', 'agent-browser')", `return ${JSON.stringify(wrap)}`)
  })
  assert.notEqual(o.code, 0, `도움말 호출이 실패했는데 대조 시험이 통과함(빈 글로 삼킴)`)
})

test('must 13 (나): 이미 다른 명령에서 쓰는 옵션(--human)을 엉뚱한 명령(get)의 옵션으로 더해도 대조 시험이 실패해야 한다', async () => {
  const o = await runCopy('wrong', ({ edit }) => edit('src/main/strict.mjs', "get: { t: S, subs:", "get: { opts: ['--human'], t: S, subs:"))
  assert.notEqual(o.code, 0, '--human 은 get 의 도움말에 없는데 표가 get 의 옵션으로 가졌어도 대조 시험이 통과함(전체 옵션 이름 집합에만 대조)')
})

test('must 13 (다): 제 명령(click)의 도움말에 있는 옵션(--human)이 표의 click 칸에서 빠져도(다른 명령에는 남음) 대조 시험이 실패해야 한다', async () => {
  const o = await runCopy('missing', ({ edit }) => edit('src/main/strict.mjs', "opts: ['--new-tab', '--human'] }", "opts: ['--new-tab'] }"))
  assert.notEqual(o.code, 0, 'click 칸에 --human 이 없는데 대조 시험이 통과함(drag·mouse 에 있다는 이유로)')
})
