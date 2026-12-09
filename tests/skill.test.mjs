// S5: mab skill 은 8KB 이하이고, 처음 보는 에이전트가 쓸 명령을 모두 적는다. 앱 없이도 나온다.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'mab.mjs')

test('mab skill: 8KB 이하, 앱 없이 종료 코드 0, 핵심 낱말', async () => {
  const r = await new Promise((res) => execFile(process.execPath, [BIN, 'skill'], { env: { ...process.env, MAB_HOME: '/nonexistent-mab' } }, (e, stdout) => res({ code: e?.code ?? 0, stdout })))
  assert.equal(r.code, 0)
  assert.ok(Buffer.byteLength(r.stdout) <= 8192, `${Buffer.byteLength(r.stdout)}바이트`)
  for (const w of ['mab js', 'newSpace', 'finish', 'receipt', 'popups', 'acceptDialog', 'download(', 'upload(', 'frame(', 'fetch(', 'waitForURL', 'adopt', 'frame @', '--frame', 'frame main', '화면 안만', '아래에 더 있음', 'snapshot --full', '--delta', '화면 밖도 나온다', 'loc=href:', 'loc=css:', 'loc=role:', '>> nth=N', '후보 셋'])
    assert.ok(r.stdout.includes(w), w)
})

// M3-2 확인 must: 안내의 한 줄 명령 예시(줄마다 "a | b | c" 로 이은 것)는 그대로 쳐도 parseArgs 를 통과해야 한다.
test('mab skill 의 한 줄 명령 예시는 모두 parseArgs 를 통과한다', async () => {
  const { parseArgs } = await import('../src/cli/mab.mjs')
  const r = await new Promise((res) => execFile(process.execPath, [BIN, 'skill'], { env: { ...process.env, MAB_HOME: '/nonexistent-mab' } }, (e, stdout) => res(stdout)))
  const fill = (s) => s.replace(/<sel>/g, '#x').replace(/<주소>/g, 'https://example.com/').replace(/<id>/g, 't5').replace(/<[^>]+>/g, 'x').replace(/\[([^\]]+)\]/g, '$1')
  const words = (s) => [...s.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2])
  let n = 0
  for (const line of r.split('\n').map((l) => l.trim()).filter((l) => /^mab (?!js\b|skill\b)/.test(l))) {
    const [, prefix = '', body] = /^mab ((?:--tab \S+ )?)(.*)$/.exec(line)
    for (const alt of body.split(' | ')) {
      const argv = words(fill(prefix + alt))
      const p = parseArgs(argv, {})
      assert.ok(!p.error && p.req, `${argv.join(' ')} → ${p.error}`)
      n++
    }
  }
  assert.ok(n >= 10, `예시 ${n}개`)
})
