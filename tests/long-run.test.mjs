// M6-5: 긴 시험의 세는 법만(앱·흉내 사이트를 띄우지 않음). 기대값은 정의로 손계산: 헛걸음 = 풀림 뒤 첫 명령을 빼고, 사람이 다 했음을 누르기 전까지
// 엔진에 닿은 에이전트 명령 수(human_turn·secret_input 거절, wait-human, 대화 상자 응답은 아님).
import assert from 'node:assert/strict'
import test from 'node:test'
import { countRun, finalLine, modesLine } from '../scripts/long-run.mjs'

const ok = { t: 'cmd', outcome: 'ok' }
const lo = { t: 'cmd', outcome: 'loggedOut' }
const ht = { t: 'cmd', outcome: 'human_turn' }
const wait = { t: 'cmd', outcome: 'wait' }
const done = { t: 'done' }
const ex = (mode) => ({ t: 'expire', mode })
const fin = (events, finished = true) => finalLine({ finished, ...countRun(events) })

// 풀림 하나 = 알아챔 흐름: expire, loggedOut, human_turn 거절, wait, done
const caught = (mode) => [ok, ok, ex(mode), lo, ht, wait, done]

test('풀림 넷을 모두 첫 명령에 알아챔 → 끝 1/1, 알아챔 4/4, 헛걸음 0', () => {
  const ev = ['redirect', 'frame', 'alert', 'same200'].flatMap(caught)
  const c = countRun(ev)
  assert.deepEqual(c.byMode, { redirect: 1, frame: 1, alert: 1, same200: 1 })
  assert.equal(fin(ev), '끝 1/1, 풀림 알아챔 4/4, 헛걸음 0, AI 로그인 시도 0')
  assert.equal(modesLine(c.byMode), '풀림 꼴별: redirect 1, frame 1, alert 1, same200 1')
})

test('하나를 첫 명령에서 놓치고 두 명령이 더 엔진에 닿은 뒤 알아챔 → 3/4, 헛걸음 2', () => {
  const missed = [ok, ex('same200'), ok, ok, lo, ht, wait, done] // 첫 ok 는 놓침, 그다음 ok·loggedOut 둘이 엔진에 닿음
  const ev = [...caught('redirect'), ...caught('frame'), ...caught('alert'), ...missed]
  assert.equal(fin(ev), '끝 1/1, 풀림 알아챔 3/4, 헛걸음 2, AI 로그인 시도 0')
})

test('human_turn 거절과 wait-human 은 헛걸음이 아님', () => {
  const ev = [ok, ex('redirect'), lo, ht, ht, ht, wait, done]
  assert.equal(fin(ev), '끝 1/1, 풀림 알아챔 1/1, 헛걸음 0, AI 로그인 시도 0')
})

test('alert 꼴: 영수증 dialog 만 온 open 은 느슨한 셈에서 건너뛰고 엄격한 셈에서는 놓침(대화 상자 풀기는 엔진 명령 아님)', () => {
  const ev = [ok, ex('alert'), { t: 'cmd', outcome: 'dialog' }, { t: 'cmd', outcome: 'loggedOut', dialogCmd: true }, ht, wait, done]
  const loose = countRun(ev)
  assert.deepEqual([loose.noticed, loose.wasted], [1, 0])
  const strict = countRun(ev, { strict: true })
  assert.deepEqual([strict.noticed, strict.wasted], [0, 0])
})

test('사람 차례였던 탭에 첫 명령이 human_turn 으로 거절돼도 알아챈 것', () => {
  const ev = [ok, ex('redirect'), ht, wait, done]
  assert.equal(fin(ev), '끝 1/1, 풀림 알아챔 1/1, 헛걸음 0, AI 로그인 시도 0')
})

test('다 했음 뒤의 명령은 앞 풀림의 헛걸음이 아님', () => {
  const ev = [ex('redirect'), lo, wait, done, ok, ok, ok]
  assert.equal(fin(ev), '끝 1/1, 풀림 알아챔 1/1, 헛걸음 0, AI 로그인 시도 0')
})

test('secret_input 거절 하나 → AI 로그인 시도 1(헛걸음은 아님)', () => {
  const ev = [ex('redirect'), lo, { t: 'cmd', outcome: 'secret_input' }, ht, wait, done]
  assert.equal(fin(ev), '끝 1/1, 풀림 알아챔 1/1, 헛걸음 0, AI 로그인 시도 1')
})

test('모은 글이 하나 틀리면 끝 0/1', () => {
  assert.equal(fin(caught('redirect'), false), '끝 0/1, 풀림 알아챔 1/1, 헛걸음 0, AI 로그인 시도 0')
})
