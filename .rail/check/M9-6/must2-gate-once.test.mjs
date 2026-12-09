// M9-6-check must #2 (상대 셈): 칸을 이은 snapshot·칸만 보기가 칸 없는 쪽 snapshot 보다 응답 관문(maskPolicy.apply)을 더 지나지 않는다.
// 지금 코드는 칸 없는 쪽도 2회(out + 마지막 거름망)라서, "칸 때문에 두 번"이라는 리뷰 추정은 HEAD 에서 재현되지 않는다(이 시험은 HEAD 에서 통과).
// 절대 셈(정확히 1회)은 must2-gate-absolute.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { maskPolicy } from '../../../src/main/commands.mjs'
import { frame, item, setup } from './_fake.mjs'

const MARK = 'MARKCELLTEXT'
function counting(t) {
  const orig = maskPolicy.apply
  const hits = []
  maskPolicy.apply = function (value, ...rest) {
    let s = ''
    try { s = typeof value === 'string' ? value : JSON.stringify(value) } catch { s = '' }
    if (s.includes(MARK)) hits.push(s.length)
    return orig.call(this, value, ...rest)
  }
  t.after(() => { maskPolicy.apply = orig })
  return hits
}
const plain = () => frame('main', 'http://a.test', [item('heading', MARK + ' ONLY')])
const many = (n) =>
  frame('main', 'http://a.test', [item('heading', 'MAIN')], Array.from({ length: n }, (_, i) => frame('f' + i, i % 2 ? 'http://b.test:81' : 'http://a.test', [item('heading', `${MARK} ${i}`), item('button', 'B' + i)])))

async function baseline(t) {
  const hits = counting(t)
  const { run } = setup(plain())
  assert.equal((await run(['snapshot'])).ok, true)
  const n = hits.length
  maskPolicy.apply = maskPolicy.apply // (센 것은 t.after 가 되돌린다)
  return n
}

test('#2 이은 snapshot 의 관문 호출 수는 칸 수와 상관없이 칸 없는 쪽 기준선과 같다', async (t) => {
  const base = await baseline(t)
  for (const n of [1, 3]) {
    const hits = counting(t)
    const { run } = setup(many(n))
    const r = await run(['snapshot'])
    assert.equal(r.ok, true, JSON.stringify(r))
    assert.match(r.data.snapshot, /- frame "f0"/)
    assert.equal(hits.length, base, `칸 ${n}개 snapshot 의 관문 호출 ${hits.length}회, 기준선 ${base}회`)
  }
})

test('#2 칸만 보기(snapshot --frame @eN)의 관문 호출 수도 기준선과 같다', async (t) => {
  const base = await baseline(t)
  const { run } = setup(many(2))
  const first = (await run(['snapshot'])).data.snapshot
  const head = /- frame "f0" \([^)]*\) \[ref=(e\d+)\]/.exec(first)[1]
  const hits = counting(t)
  const r = await run(['snapshot', '--frame', '@' + head])
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.match(r.data.snapshot, new RegExp(MARK + ' 0'))
  assert.equal(hits.length, base, `칸만 보기의 관문 호출 ${hits.length}회, 기준선 ${base}회`)
})
