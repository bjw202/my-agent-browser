// M11-7 must 1 재현 (임시 소켓·가짜 핸들러, 앱·운영체제 창 없음): 소켓 서버가 내보내는 실패 답에는 늘 code 가 있어야 한다.
// 지금 실패해야 함: 잘못된 JSON 한 줄, 너무 큰 요청, 핸들러가 던지는 요청의 답에 code 가 없다(failShapeWith 는 핸들러의 정상 반환만 감쌈).
// 지금도 통과해야 함(대조): 정상 요청의 답 꼴({ ok: true, data }), 핸들러가 실패 답을 돌려줄 때의 code.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import test from 'node:test'
import { startServer } from '../../../src/main/server.mjs'

const dir = fs.mkdtempSync('/tmp/m117s-')
const socketPath = path.join(dir, 's.sock')
let server
test.before(async () => {
  assert.ok(socketPath.length < 90 && !dir.startsWith('/tmp/mab-ab-'))
  server = await startServer(async (req) => {
    if (req?.op === 'boom') throw new Error('핸들러 안 예외')
    if (req?.op === 'fail') return { ok: false, code: 'usage', error: '쓰는 법' }
    return { ok: true, data: { n: 1 } }
  }, { socketPath })
})
test.after(async () => {
  await server.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

// payload 를 보내고 답 한 줄을 받는다. big 이면 줄바꿈 없이 5MB 를 흘린다(서버가 먼저 끊어도 쓰기 오류는 무시).
function ask(payload, { big = false } = {}) {
  return new Promise((resolve) => {
    const c = net.createConnection(socketPath)
    let buf = ''
    c.setEncoding('utf8')
    c.on('error', () => {})
    c.on('data', (d) => (buf += d))
    c.on('close', () => {
      try { resolve(JSON.parse(buf)) } catch { resolve({ unparsable: buf.slice(0, 80) }) }
    })
    c.on('connect', async () => {
      if (!big) return c.write(payload)
      const chunk = 'x'.repeat(256 * 1024)
      for (let i = 0; i < 24 && !c.destroyed && !c.writableEnded; i++) {
        if (!c.write(chunk)) await new Promise((r) => c.once('drain', r).once('close', r))
      }
    })
  })
}

test('대조: 정상 요청은 ok:true 와 data 를 돌려준다', async () => {
  const r = await ask(JSON.stringify({ op: 'x' }) + '\n')
  assert.deepEqual(r, { ok: true, data: { n: 1 } })
})
test('대조: 핸들러가 실패 답을 돌려주면 그 code 가 그대로 간다', async () => {
  const r = await ask(JSON.stringify({ op: 'fail' }) + '\n')
  assert.equal(r.ok, false)
  assert.equal(r.code, 'usage')
})
test('잘못된 JSON 한 줄의 실패 답에는 code 가 있어야 한다', async () => {
  const r = await ask('{이건 JSON 이 아님\n')
  console.log(`  [사실:잘못된 JSON] 답 키 ${JSON.stringify(Object.keys(r))} code=${JSON.stringify(r.code)}`)
  assert.equal(r.ok, false, '시험 쪽 문제: 실패 답이어야 함')
  assert.equal(typeof r.code, 'string')
  assert.ok(r.code.length > 0, 'code 가 비어 있음')
})
test('너무 큰 요청(줄바꿈 없는 5MB)의 실패 답에는 code 가 있어야 한다', async () => {
  const r = await ask('', { big: true })
  console.log(`  [사실:너무 큰 요청] 답 키 ${JSON.stringify(Object.keys(r))} code=${JSON.stringify(r.code)}`)
  assert.equal(r.ok, false, '시험 쪽 문제: 실패 답이어야 함: ' + JSON.stringify(r).slice(0, 100))
  assert.equal(typeof r.code, 'string')
  assert.ok(r.code.length > 0, 'code 가 비어 있음')
})
test('핸들러가 던지는 요청의 실패 답에는 code 가 있어야 한다', async () => {
  const r = await ask(JSON.stringify({ op: 'boom' }) + '\n')
  console.log(`  [사실:핸들러 예외] 답 키 ${JSON.stringify(Object.keys(r))} code=${JSON.stringify(r.code)}`)
  assert.equal(r.ok, false, '시험 쪽 문제: 실패 답이어야 함')
  assert.equal(typeof r.code, 'string')
  assert.ok(r.code.length > 0, 'code 가 비어 있음')
  assert.ok(!JSON.stringify(r).includes('핸들러 안 예외'), '예외 글이 답에 새면 안 됨(지금도 통과해야 함)')
})
