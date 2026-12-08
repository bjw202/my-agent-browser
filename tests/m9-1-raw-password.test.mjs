// M9-1 (다): 다른 출처 칸 안 비밀번호 칸의 합성 값이 엔진 snapshot 원문(앱 응답 관문 앞)에 없고 점 길이가 고정이다 — 다리의 비밀번호 칸 가림(password-ax-mask)이 자식 세션 답에도 걸린다.
// 원문은 시험 전용 시작점(m9-1-raw-main.mjs, 제품 main 을 그대로 부르고 엔진 답만 임시 앱 자리 파일에 적음)으로 읽는다. 앱 관문 뒤 답(mab snapshot)도 같이 본다.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { M9_PASSWORD } from '../scripts/intranet-sim/server.mjs'
import { frontApp, refsOf, sleep, snapText, startEnv } from './m9-1-env.mjs'

let env
const front0 = frontApp()
test.before(async () => { env = await startEnv('p', 'tests/m9-1-raw-main.mjs') })
test.after(async () => {
  const r = await env.stop()
  assert.equal(r.daemonPidFiles, 0)
  assert.equal(frontApp(), front0)
})
const rawLines = () => {
  try { return fs.readFileSync(path.join(env.home, 'raw-engine.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) } catch { return [] }
}
const iframeRefs = (r) => Object.entries(refsOf(r)).filter(([, v]) => v?.role === 'Iframe').map(([k]) => k)

test('(다) 다른 출처 칸 안 비밀번호 칸: 엔진 원문에 합성 값이 없고 점은 8개로 고정, 값 길이(15)와 다르다', async () => {
  const tab = await env.open(`${env.sim.app}/m9/xpw`)
  await sleep(300)
  const before = rawLines().length
  const s0 = await env.run(tab, ['snapshot'])
  let inFrame = null
  let cur = s0
  for (let k = 0; k < iframeRefs(s0).length; k++) {
    if (k > 0) { await env.run(tab, ['frame', 'main']); cur = await env.run(tab, ['snapshot']) }
    await env.run(tab, ['frame', '@' + iframeRefs(cur)[k]])
    const s = await env.run(tab, ['snapshot'])
    if (snapText(s).includes('CELL PW')) { inFrame = s; break }
  }
  assert.ok(inFrame, '다른 출처 칸(CELL PW)이 snapshot 에 나와야 한다(자식 세션이 엔진에 이어졌다)')
  const raw = rawLines().slice(before)
  const rawCell = raw.filter((r) => JSON.stringify(r.data ?? '').includes('CELL PW'))
  assert.ok(rawCell.length >= 1, '엔진 원문 기록에 칸 안 snapshot 이 있어야 한다(관문 앞을 실제로 본 것)')
  const rawText = JSON.stringify(rawCell)
  assert.ok(!rawText.includes(M9_PASSWORD), '엔진 원문에 합성 비밀번호 값이 없어야 한다')
  const dots = [...rawCell.map((r) => String(r.data?.snapshot ?? '')).join('\n').matchAll(/(•+|\*+)/g)].map((m) => m[1].length)
  assert.ok(dots.length >= 1, `비밀번호 칸 줄에 점이 있어야 한다: ${rawCell.map((r) => String(r.data?.snapshot ?? '')).join('|').slice(0, 300)}`)
  assert.ok(dots.every((n) => n === 8), `점은 8개로 고정이어야 한다(값 길이 ${M9_PASSWORD.length}): ${dots}`)
  // 앱 관문 뒤 답에도 없다
  assert.ok(!JSON.stringify(inFrame).includes(M9_PASSWORD))
  // 기록 전체(이 탭의 모든 snapshot 원문)에도 없다
  assert.ok(!JSON.stringify(rawLines()).includes(M9_PASSWORD))
  await env.send({ op: 'tab-close', tab })
})
