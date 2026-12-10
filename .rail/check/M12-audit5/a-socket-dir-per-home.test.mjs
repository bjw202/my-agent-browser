// M12 감사5 A (must 2): 엔진 소켓 폴더가 앱 자리(MAB_HOME)마다 따로여야 한다. 고치지 않는 재현 시험.
//
// 재현하는 것: paths.mjs 의 engineSocketDir 는 MAB_ENGINE_SOCKET_DIR 가 없으면 앱 자리와 상관없이 `/tmp/mab-ab-<uid>` 를 준다.
//   그래서 임시 앱 자리로 뜬 앱이 시작·끝 때 하는 데몬 정리가 주인 앱(기본 앱 자리)의 데몬까지 닫을 수 있다.
// 지금 실패해야 하는 것: ① 서로 다른 임시 MAB_HOME 둘의 값이 서로 다르고 기본 앱 자리 값과도 다름, ④ 임시 자리 값의 길이 60바이트 이하(지금은 같은 값이라 ①만 실패; ④는 지금도 통과 가능), ⑤ 같은 MAB_HOME 이면 늘 같은 값(지금도 통과).
// 대조(지금도 통과): ② 기본 앱 자리 env(MAB_HOME 없음) → `/tmp/mab-ab-<uid>`, ③ MAB_ENGINE_SOCKET_DIR 를 주면 그 값.
// 함수만 직접 부른다(앱을 띄우지 않음, HOME 을 바꾸지 않음). 기본 앱 자리 판단은 paths.mjs 의 isDefaultAppHome.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { engineSocketDir, isDefaultAppHome } from '../../../src/main/paths.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a5-a-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })
const h1 = path.join(tmp, 'h1'); const h2 = path.join(tmp, 'h2')
fs.mkdirSync(h1); fs.mkdirSync(h2)
const base = {} // 기본 앱 자리 env: MAB_HOME 없음
const uid = process.getuid?.() ?? 'u'

test('A 대조 ②: 기본 앱 자리 env → /tmp/mab-ab-<uid>', () => {
  assert.equal(isDefaultAppHome(base), true)
  assert.equal(engineSocketDir(base), `/tmp/mab-ab-${uid}`)
})

test('A 대조 ③: MAB_ENGINE_SOCKET_DIR 를 주면 그 값', () => {
  assert.equal(engineSocketDir({ MAB_ENGINE_SOCKET_DIR: '/tmp/x-explicit', MAB_HOME: h1 }), '/tmp/x-explicit')
})

test('A ①: 서로 다른 임시 MAB_HOME 둘은 값이 서로 다르고 기본 앱 자리 값과도 다르다', () => {
  assert.equal(isDefaultAppHome({ MAB_HOME: h1 }), false)
  const d = engineSocketDir(base)
  const a = engineSocketDir({ MAB_HOME: h1 })
  const b = engineSocketDir({ MAB_HOME: h2 })
  assert.notEqual(a, b, '임시 자리 둘이 같은 소켓 폴더를 씀')
  assert.notEqual(a, d, '임시 자리 1 이 주인 앱 소켓 폴더를 씀')
  assert.notEqual(b, d, '임시 자리 2 가 주인 앱 소켓 폴더를 씀')
})

test('A ④: 임시 자리 값의 경로는 60바이트 이하(소켓 이름이 붙음)', () => {
  for (const h of [h1, h2]) assert.ok(Buffer.byteLength(engineSocketDir({ MAB_HOME: h })) <= 60, engineSocketDir({ MAB_HOME: h }))
})

test('A ⑤: 같은 MAB_HOME 이면 언제 불러도 같은 값', () => {
  assert.equal(engineSocketDir({ MAB_HOME: h1 }), engineSocketDir({ MAB_HOME: h1 }))
})
