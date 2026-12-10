// M12 감사5 E (must 1 재현): 엔진 데몬 강제 끄기(killDaemon)는 신호 바로 앞에서 한 번 더 확인해야 한다.
// 지금 코드는 commandOf 를 한 번 보고 곧장 SIGKILL 을 보낸다 — 본 뒤 번호가 다시 쓰이면 남의 프로세스에 신호가 간다.
// 계약: 신호 직전 확인 결과가 첫 확인 결과와 글자 그대로 같을 때만 신호를 보낸다. 그러려면 commandOf 글에 프로세스 시작 시각이 들어 있어야 한다.
// 지금 실패해야 하는 것: ① 다시 쓰임 흉내(두 번째 글이 다름) ② 같은 명령줄·다른 시작 시각 ⑤ 진짜 commandOf 글에 시작 시각이 없음.
// 지금도 통과하는 대조: ③ 모든 호출이 같은 맞는 글이면 끝낸다 ④ 첫 글부터 안 맞으면 안 끝낸다.
// 이번 판의 알려진 한계: 다시 확인과 신호 사이 틈은 남는다(주인 결정 2026-12-10, 항목 102).
// 안전: 신호를 받는 것은 이 시험이 띄운 자기 자식뿐이다(거둬지기 전엔 번호가 다시 쓰이지 않음). 마무리는 cleanupOwn 으로만 한다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { Engine, engineBinary } from '../../../src/main/engine.mjs'
import { cleanupOwn } from '../../../tests/helpers/own-procs.mjs'

const TAB = 't1'

function setup() {
  const dir = fs.mkdtempSync('/tmp/a5e-')
  const eng = new Engine({ home: path.join(dir, 'home'), socketDir: path.join(dir, 'sock'), runId: 'a5e' })
  const child = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' })
  const session = eng.sessionOf(TAB)
  fs.writeFileSync(path.join(eng.socketDir, `${session}.pid`), `${child.pid}\n`)
  const good = (stamp = '') => `${stamp}${engineBinary()} AGENT_BROWSER_SESSION=${session} AGENT_BROWSER_SOCKET_DIR=${eng.socketDir}`
  const exited = new Promise((res) => child.once('exit', res))
  const cleanup = () => { cleanupOwn(child); fs.rmSync(dir, { recursive: true, force: true }) }
  return { eng, child, good, exited, cleanup }
}

const alive = (c) => c.exitCode === null && c.signalCode === null
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function scripted(eng, texts) {
  const calls = []
  eng.commandOf = async () => { calls.push(1); return texts[Math.min(calls.length - 1, texts.length - 1)] }
  return calls
}

test('E① 다시 쓰임 흉내: 두 번째 글이 다른 프로세스면 신호를 안 보낸다', async () => {
  const s = setup()
  try {
    const calls = scripted(s.eng, [s.good(), '/usr/bin/other-process --flag'])
    assert.equal(await s.eng.killDaemon(TAB), false)
    await wait(300)
    assert.equal(alive(s.child), true)
    assert.ok(calls.length >= 2, `commandOf 는 신호 직전에 다시 불려야 한다(불린 수 ${calls.length})`)
  } finally { s.cleanup() }
})

test('E② 같은 명령줄·다른 시작 시각이면 신호를 안 보낸다', async () => {
  const s = setup()
  try {
    scripted(s.eng, [s.good('Mon Dec  7 10:00:00 2026 '), s.good('Mon Dec  7 10:00:09 2026 ')])
    assert.equal(await s.eng.killDaemon(TAB), false)
    await wait(300)
    assert.equal(alive(s.child), true)
  } finally { s.cleanup() }
})

test('E③ 대조: 모든 호출이 같은 맞는 글이면 SIGKILL 로 끝낸다', async () => {
  const s = setup()
  try {
    scripted(s.eng, [s.good('Mon Dec  7 10:00:00 2026 ')])
    assert.equal(await s.eng.killDaemon(TAB), true)
    await Promise.race([s.exited, wait(3000)])
    assert.equal(s.child.signalCode, 'SIGKILL')
  } finally { s.cleanup() }
})

test('E④ 대조: 첫 글부터 안 맞으면 안 끝낸다', async () => {
  const s = setup()
  try {
    scripted(s.eng, ['/usr/bin/other-process --flag'])
    assert.equal(await s.eng.killDaemon(TAB), false)
    await wait(300)
    assert.equal(alive(s.child), true)
  } finally { s.cleanup() }
})

test('E⑤ 진짜 commandOf 글에 프로세스 시작 시각(연도·시:분:초)이 들어 있다', async () => {
  const s = setup()
  try {
    const out = await s.eng.commandOf(s.child.pid)
    assert.ok(out.trim().length > 0, 'ps 가 자기 자식을 보여야 한다')
    assert.match(out, /\b\d{1,2}:\d{2}:\d{2}\b/, '시:분:초 가 없다')
    assert.match(out, /\b20\d{2}\b/, '연도 4자리가 없다')
  } finally { s.cleanup() }
})
