// M12 감사3b #A — 남의 것은 찾지도 건드리지도 않는다. 주인 결정 2026-12-10.
// 계약: s14 stop·시험 도우미는 ps 로 훑기·글자/표지로 고르기·pid 신호를 모두 하지 않는다(자기 묶음 손잡이만).
//   stop 은 state.json `control` 소켓에 {"op":"stop","runId":<state.json runId>} 을 보내고 같은 runId 의 ok 답을 받으면 끝난 것으로 본다.
// 방식: audit3b-preload.mjs 로 child_process 6종·process.kill 을 기록만 하는 가짜로 바꿔 stop 을 통째로 돈다.
// 지금 실패해야 함: ① ps 부름·process.kill 부름이 있다(대역이 stop 요청을 받지 못함도 같이) ② 도우미가 ps 를 부른다, hasRunMarker 등 이름이 내보내져 있다 ③ spawnGroup·closeGroup 이 없다.
// 지금도 통과해야 함(대조): 없음(A 는 전부 새 계약). ①의 "stop 이 요청 1회를 보냄"도 지금은 ESRCH 로 감독을 죽은 것으로 보아 실패한다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { aliveMine, killOwn, root, runStop, S14, sleep, spawnOutsider, spawnTree, tmp } from './lib.mjs'

const FORBIDDEN = ['processHasRunMarker', 'processMentions', 'hasRunMarker', 'countMarked']

test('① stop 통째 실행: 어떤 child_process 부름에도 ps 가 없고 process.kill 부름이 0회(신호 0 포함), 대역은 요청 1회를 받는다', { timeout: 120_000 }, async () => {
  const r = await runStop()
  assert.equal(r.requests.length, 1, `stop 요청 ${r.requests.length}회(대조): ${r.out.slice(-300)}`)
  assert.deepEqual(r.ps, [], `ps 부름: ${JSON.stringify(r.ps)}`)
  assert.deepEqual(r.kills, [], `process.kill 부름(신호 0 포함): ${JSON.stringify(r.kills)}`)
})

test('② 시험 도우미(orphan-targets.mjs)의 내보낸 함수를 부를 때 ps 부름 0회', { timeout: 60_000 }, async () => {
  const fs = await import('node:fs')
  const logFile = path.join(tmp, 'helper-calls.log')
  const code = `
    const m = await import(${JSON.stringify(pathToFileURL(path.join(root, 'tests/helpers/orphan-targets.mjs')).href)})
    const args = [987654, 'ab'.repeat(16)]
    for (const [k, f] of Object.entries(m)) { if (typeof f !== 'function') continue
      for (const a of [args, [[], {}], [[]], [{}]]) { try { const r = f(...a); if (r && typeof r.then === 'function') await r.catch(() => {}) } catch {} } }
  `
  const c = spawn(process.execPath, ['--import', pathToFileURL(path.join(import.meta.dirname, 'audit3b-preload.mjs')).href, '--input-type=module', '-e', code], { env: { ...process.env, B_LOG: logFile }, stdio: 'ignore' })
  await new Promise((r) => c.on('close', r))
  const calls = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  const ps = calls.filter((x) => x.k === 'cp' && path.basename(x.file) === 'ps')
  assert.deepEqual(ps, [], `도우미가 ps 를 부름: ${JSON.stringify(ps)}`)
  assert.deepEqual(calls.filter((x) => x.k === 'kill'), [], '도우미가 process.kill 을 부름')
})

test('② 이름: 도우미와 s14-run 은 "글자·표지로 남의 프로세스 고르기" 이름을 내보내지 않는다(내보낸 이름 목록으로 봄)', async () => {
  const helper = Object.keys(await import(path.join(root, 'tests/helpers/orphan-targets.mjs')))
  const s14 = Object.keys(await import(S14))
  for (const [who, names] of [['orphan-targets.mjs', helper], ['s14-run.mjs', s14]]) {
    const bad = names.filter((n) => FORBIDDEN.includes(n))
    assert.deepEqual(bad, [], `${who} 가 내보냄: ${bad}`)
  }
})

test('③ 남의 것 대조: 묶음 밖 같은 환경 표지 프로세스는 묶음 닫기 뒤에도 살아 있다', { timeout: 60_000 }, async () => {
  const { spawnGroup, closeGroup } = await import(S14)
  assert.equal(typeof spawnGroup, 'function', 'spawnGroup 이 없음'); assert.equal(typeof closeGroup, 'function', 'closeGroup 이 없음')
  const outsider = spawnOutsider()
  const tree = await spawnTree(spawnGroup)
  try {
    assert.ok(tree.grandPid > 0, '손자를 못 띄움')
    assert.ok(aliveMine(outsider.pid), '남의 대역이 안 떠 있음(시험 자체 오류)')
    const ok = await closeGroup(tree.child, { graceMs: 300 })
    assert.equal(ok, true)
    await sleep(200)
    // 남의 것은 건드리지 않음 단언
    assert.equal(aliveMine(outsider.pid), true, '묶음 닫기가 묶음 밖 남의 프로세스를 죽였음')
  } finally { killOwn(tree.child); try { outsider.kill('SIGKILL') } catch {} }
})
