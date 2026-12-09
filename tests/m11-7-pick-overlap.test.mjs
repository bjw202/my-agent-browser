// M11-7 must 8 재현 (가짜 탭·가짜 엔진): 같은 탭의 겹친 pick 두 개 — 고르기 신호(fileChooserOpened)는 그 신호를 낳은 pick 에만 가야 한다.
// 가짜 탭의 chooserBegin/Wait/End 는 실제 tabs.mjs 와 같은 뜻(탭 공유 events, mark, 안 가져간 마지막 신호를 가져감, claimed)으로 옮겼다.
// 장벽: 두 pick 이 모두 chooserBegin 에 닿을 때까지 기다리되 300ms 가 지나면 진행한다(고침이 pick 을 줄 세워도 끝남). 그래서 두 pick 은 같은 mark(0)로 시작한다.
// 장면: pick A(#a)의 click 은 엔진에서 20ms 에 고르기 신호를 내고 200ms 에 돌아온다. pick B(#b)의 click 은 신호 없이 5ms 에 돌아온다(대상 없는 pick).
// 지금 실패해야 함: B 가 A 의 신호를 가져가 B 의 파일이 A 의 칸에 들어가고 A 는 no_chooser 가 된다. 기대: A 는 자기 파일로 ok, B 는 no_chooser, 파일 넣기는 정확히 A 몫 한 번.
// 지금도 통과해야 함(대조): pick 하나만 있을 때는 ok.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { makeFake, sleep } from './m11-7-fake.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm117o-'))
const fileA = path.join(dir, 'A.txt'), fileB = path.join(dir, 'B.txt')
fs.writeFileSync(fileA, 'a'); fs.writeFileSync(fileB, 'b')
test.after(() => fs.rmSync(dir, { recursive: true, force: true }))

function fake({ barrier }) {
  const st = { events: [], n: 0, fills: [], begins: 0, waiters: [] }
  const tabs = {
    chooserBegin: async () => {
      st.begins++
      st.n++
      if (barrier) {
        await Promise.race([new Promise((r) => { st.waiters.push(r); if (st.waiters.length >= 2) st.waiters.forEach((w) => w()) }), sleep(300)]) // 둘이 닿았거나 300ms
      }
      return { mark: st.events.length }
    },
    chooserWait: async (_id, tok, ms = 3000) => {
      const end = Date.now() + ms
      while (Date.now() < end) {
        const e = st.events.slice(tok.mark).filter((x) => !x.claimed)
        if (e.length) { e[e.length - 1].claimed = true; return e[e.length - 1] }
        await sleep(30)
      }
      return null
    },
    chooserEnd: async (_id, tok) => {
      const opened = st.events.slice(tok.mark).filter((e) => !e.claimed)
      if (--st.n <= 0) { st.n = 0; st.events.length = 0 }
      return opened
    },
    chooserFill: async (_id, ev, files) => (st.fills.push({ node: ev.backendNodeId, names: files.map((f) => path.basename(f)) }), true),
  }
  const f = makeFake(tabs, async (args) => {
    if (args[0] === 'click' && args[1] === '#a') {
      await sleep(20)
      st.events.push({ backendNodeId: 101, mode: 'selectSingle', claimed: false })
      await sleep(180)
    } else if (args[0] === 'click') await sleep(5)
    return { success: true, data: { ok: 1 } }
  })
  return { ...f, st }
}

test('대조: pick 하나만 있으면 자기 신호로 자기 파일이 들어간다', async () => {
  const { run, st } = fake({ barrier: false })
  const r = await run(['pick', '#a', 'A.txt'], dir)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(st.fills, [{ node: 101, names: ['A.txt'] }])
})
test('겹친 pick 두 개: 신호를 낳은 A 만 자기 파일로 ok, 대상 없는 B 는 no_chooser 이고 B 파일은 넣히지 않는다', async () => {
  const { run, st } = fake({ barrier: true })
  const [a, b] = await Promise.all([run(['pick', '#a', 'A.txt'], dir), run(['pick', '#b', 'B.txt'], dir)])
  console.log(`  [사실] 두 pick 시작 ${st.begins}번 · A ok=${a.ok} code=${a.code} · B ok=${b.ok} code=${b.code} · 넣기 ${JSON.stringify(st.fills)}`)
  assert.equal(st.begins, 2, '시험 쪽 문제: 두 pick 이 모두 시작해야 함')
  assert.equal(b.ok, false, 'B 가 남의 신호로 성공함')
  assert.equal(b.code, 'no_chooser')
  assert.ok(!st.fills.some((x) => x.names.includes('B.txt')), 'B 의 파일이 넣힘')
  assert.equal(a.ok, true, `A 가 자기 신호를 못 받음: ${JSON.stringify(a)}`)
  assert.deepEqual(st.fills, [{ node: 101, names: ['A.txt'] }])
})
