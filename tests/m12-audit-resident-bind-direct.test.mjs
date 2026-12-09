// M12 감사 must 3 (a-resident-bind-direct): 상주 실행에 묶인(bind) 요청의 prompt 글 수락·pick 은 앱이 직접 쓰는 순간의 묶기를 다시 보지 않는다.
// 지금 실패해야 함: 쓰는 순간 직전(chooserBegin 이 풀릴 때 / chooserWait 이 풀릴 때) 탭이 원래 공간에서 빠져도 handleDialog 글 1회 / chooserFill 1회·성공 → bind_outside 와 0회여야 함.
// 지금도 통과해야 함(대조): 안 빠지면 각각 1회·성공.
// 파일 고르기는 가짜 chooser 함수만 쓴다(운영체제 창 없음). pick 의 파일은 임시 폴더에 합성 글만 담아 만든다.
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { sleep, world, ZERO } from '../.rail/check/M12-8/a-fake.mjs'

const TEXT = '합성일반글-audit3' // 비밀값 아님
const P = { type: 'prompt', message: '이름?', defaultPrompt: '기본' }
const dir = mkdtempSync(path.join(tmpdir(), 'mab-audit3-')); const FILE = path.join(dir, 'a.txt'); writeFileSync(FILE, '합성')

function fake(kind, flipAt) {
  const st = { handled: 0, filled: 0 }; let wref
  const leave = () => wref.tabs.assign('t1', { space: null }) // 원래 공간에서 빠짐
  const w = world({
    over: () => ({
      dialogOf: () => (kind === 'dialog' ? P : null), strictOf: () => false, humanTurnOf: () => null, passwordInfo: async () => ZERO, loginBegin: async () => null, loginCheck: async () => null,
      chooserBegin: async () => { if (flipAt === 'begin') { await sleep(100); leave() } return { mark: 0 } },
      chooserWait: async () => { if (flipAt === 'wait') { await sleep(100); leave() } return { mode: 'selectOne' } },
      chooserFill: async () => { st.filled++; return true }, chooserEnd: async () => [],
      handleDialog: async () => { st.handled++; return true },
    }),
  })
  wref = w
  return { w, st }
}
async function go(kind, flipAt) {
  const { w, st } = fake(kind, flipAt)
  const a = (await w.h({ op: 'space-create', name: 'p' })).data
  const args = kind === 'dialog' ? ['dialog', 'accept', TEXT] : ['pick', '@e1', FILE]
  const r = await w.h({ op: 'run', tab: a.tab, args, bind: a.space })
  console.log(`  [사실:${kind}/${flipAt ?? '대조'}] ok=${r.ok} code=${r.code} 글 ${st.handled}회 파일넣기 ${st.filled}회`)
  return { r, st }
}
test('대조(prompt): 안 빠지면 글 1회·성공', async () => {
  const { r, st } = await go('dialog', null); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(st.handled, 1)
})
test('대조(pick): 안 빠지면 파일 넣기 1회·성공', async () => {
  const { r, st } = await go('pick', null); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(st.filled, 1)
})
test('상주에 묶인 prompt 수락: 쓰기 직전(chooserBegin 풀릴 때) 탭이 공간에서 빠지면 bind_outside·글 0회', async () => {
  const { r, st } = await go('dialog', 'begin')
  assert.equal(st.handled, 0, '묶인 공간 밖으로 빠진 탭에 글이 들어감'); assert.equal(r.code, 'bind_outside'); assert.ok(!JSON.stringify(r).includes(TEXT))
})
test('상주에 묶인 pick: 파일 넣기 직전(chooserWait 풀릴 때) 탭이 공간에서 빠지면 bind_outside·파일 넣기 0회', async () => {
  const { r, st } = await go('pick', 'wait')
  assert.equal(st.filled, 0, '묶인 공간 밖으로 빠진 탭에 파일이 들어감'); assert.equal(r.code, 'bind_outside')
})
