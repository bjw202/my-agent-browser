// M12-audit3 #7: 2f5c913 에서 상주 시험과 함께 지워진 --label 회귀 단언 되살림(잠긴 재현 .rail/check/M12-audit3/c 의 사본)
// M12 재감사 must 7 뒷부분 (c-bind-ops): .rail/check/RETIRED.md 의 `M12-audit/a-resident-bind-direct` 짝은 bind 붙은 prompt 글·pick·finish 요청을 직접 보는 단언이 없다
// (m12-audit2-resident-off 는 get·click·fill·탭 만들기·공간 목록만 본다).
// 계약: 진짜 createHandler + 가짜 탭·가짜 엔진에서 bind 가 붙은 (1) 대화 상자 accept 글(prompt) (2) pick (3) 작업 공간 finish(op 이름 space-finish) 각각이 엔진 0회·탭 쓰기 0회·code feature_off.
// 지금도 통과일 수 있음(입구에서 한 줄로 거절하므로). 잡는지는 입구 거절을 잠깐 지우는 돌연변이로 따로 확인한다(보고 참조).
// 대조: bind 없는 같은 요청은 feature_off 가 아니다. 앱·운영체제 창 없음(파일 고르기는 가짜 chooser 함수).
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { world, ZERO } from './m12-8-support/fake.mjs'

const dir = mkdtempSync(path.join(tmpdir(), 'mab-audit3c-')); const FILE = path.join(dir, 'a.txt'); writeFileSync(FILE, '합성')
const TEXT = '합성일반글-audit3c' // 비밀값 아님
const P = { type: 'prompt', message: '이름?', defaultPrompt: '기본' }

function app() {
  const calls = { create: 0, close: 0, assign: 0, handled: 0, filled: 0, chooserBegin: 0 }
  const w = world({
    over: () => ({
      dialogOf: () => P, strictOf: () => false, humanTurnOf: () => null, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null,
      handleDialog: async () => { calls.handled++; return true },
      chooserBegin: async () => { calls.chooserBegin++; return { mark: 0 } }, chooserWait: async () => ({ mode: 'selectOne' }),
      chooserFill: async () => { calls.filled++; return true }, chooserEnd: async () => [],
    }),
  })
  for (const k of ['create', 'close', 'assign']) { const f = w.tabs[k].bind(w.tabs); w.tabs[k] = (...a) => (calls[k]++, f(...a)) }
  return { w, calls }
}
const OPS = [
  ['대화 상자 accept 글(prompt)', (a) => ({ op: 'run', tab: a.tab, args: ['dialog', 'accept', TEXT] })],
  ['pick', (a) => ({ op: 'run', tab: a.tab, args: ['pick', '@e1', FILE] })],
  ['작업 공간 finish', (a) => ({ op: 'space-finish', space: a.space })],
]
for (const [name, mk] of OPS) {
  test(`bind 붙은 ${name}: 엔진 0회·탭 쓰기 0회·code feature_off`, async () => {
    const { w, calls } = app()
    const a = (await w.h({ op: 'space-create', name: 'p' })).data
    const base = { ...calls }; const logN = w.log.length
    const r = await w.h({ ...mk(a), bind: a.space })
    assert.equal(r.code, 'feature_off', JSON.stringify(r))
    assert.equal(w.log.length, logN, '엔진이 불림')
    assert.deepEqual(calls, base, '탭 쓰기·글 넣기·파일 넣기가 일어남')
    assert.ok(!JSON.stringify(r).includes(TEXT))
  })
  test(`대조: bind 없는 ${name} 는 feature_off 가 아니다`, async () => {
    const { w } = app()
    const a = (await w.h({ op: 'space-create', name: 'p' })).data
    const r = await w.h(mk(a))
    assert.notEqual(r.code, 'feature_off', JSON.stringify(r))
  })
}
