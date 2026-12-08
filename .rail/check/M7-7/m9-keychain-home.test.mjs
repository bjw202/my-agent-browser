// M7-7 must 9: 기본 앱 자리(MAB_HOME 없음)로 뜬 앱이 시험·조용함 표지를 물려받으면 시험 모드는 꺼지는데(isTestProfile=false) 흉내 키체인은 켜진다.
// 앱을 띄우지 않는다(고친 뒤 이 시험이 진짜 키체인 창을 띄울 수 있다). 순수 판정 함수만 부른다. 함수 이름(isTestProfile, needsMockKeychain)에 묶인 시험이다.
// 약속: 주인 자리(기본 앱 자리)는 어떤 표지가 물려와도 흉내 키체인으로 열리지 않는다 → "시험 모드 아님"과 "흉내 키체인 켬"이 동시에 나오면 안 된다.
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { isTestProfile, needsMockKeychain } from '../../../src/main/paths.mjs'

const FAKE_HOME = path.join(os.tmpdir(), 'm77-fake-home') // 실제 홈이 아닌 가짜 홈(디스크에 만들지 않음)
for (const [name, env] of [
  ['MAB_TEST_MODE=1 만', { MAB_TEST_MODE: '1' }],
  ['MAB_QUIET=1 만', { MAB_QUIET: '1' }],
  ['MAB_TEST_MODE=1 과 MAB_QUIET=1', { MAB_TEST_MODE: '1', MAB_QUIET: '1' }],
]) {
  test(`must 9: MAB_HOME 없는 기본 앱 자리 + ${name}`, () => {
    const profile = isTestProfile(env, FAKE_HOME)
    const mock = needsMockKeychain(env, 'darwin', FAKE_HOME)
    assert.equal(profile, false, '기본 앱 자리는 시험 모드가 아니어야 한다(이 단언은 지금도 맞음)')
    assert.equal(mock, false, `기본 앱 자리인데 흉내 키체인이 켜짐(isTestProfile=${profile}, needsMockKeychain=${mock})`)
  })
}

test('대조: 임시 MAB_HOME 의 시험 앱은 시험 모드이고 흉내 키체인을 쓴다(고친 뒤에도 그대로여야 함)', () => {
  const env = { MAB_TEST_MODE: '1', MAB_QUIET: '1', MAB_HOME: path.join(os.tmpdir(), 'm77-some-test-home') }
  assert.equal(isTestProfile(env, FAKE_HOME), true)
  assert.equal(needsMockKeychain(env, 'darwin', FAKE_HOME), true)
})
