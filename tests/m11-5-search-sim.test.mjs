// M11-5: 흉내 사이트의 옛 검색 화면(/m11/search)과 과제 T18. 기대는 표·과제 뜻에서: 작가를 보내면 태그 목록이 바뀌고(숨은 상태 값 포함),
// 태그를 고르고 Search 하면 정한 글이 나오며, 상태 값이 어긋나거나 고르지 않으면 결과 없이 오류. 공개 사이트는 부르지 않는다(127.0.0.1 만).
import assert from 'node:assert/strict'
import test from 'node:test'
import { startSim } from '../scripts/intranet-sim/server.mjs'
import { TASKS } from '../scripts/tasks.mjs'
import fs from 'node:fs'

const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) }).then(async (r) => ({ status: r.status, html: await r.text() }))
const state = (html) => /name="__VIEWSTATE" value="([^"]*)"/.exec(html)?.[1]

test('빈 화면은 태그 목록이 잠겨 있고 숨은 상태 값이 있다', async () => {
  const sim = await startSim()
  try {
    const html = await (await fetch(`${sim.app}/m11/search`)).text()
    assert.match(html, /<select name="tag" id="tag" disabled>/)
    assert.ok(state(html))
    assert.doesNotMatch(html, /id="results"/)
  } finally { await sim.close() }
})

test('작가를 보내면 그 작가의 태그만 열리고, 상태 값으로 Search 하면 정한 글이 나온다', async () => {
  const sim = await startSim()
  try {
    const u = `${sim.app}/m11/search`
    const a = await post(u, { __VIEWSTATE: '', __EVENTTARGET: 'author', author: 'Ada Fixture', tag: '' })
    assert.match(a.html, /<option value="change">/)
    assert.match(a.html, /<option value="harvest">/)
    assert.doesNotMatch(a.html, /value="orbit"/)
    const r = await post(u, { __VIEWSTATE: state(a.html), __EVENTTARGET: '', author: 'Ada Fixture', tag: 'change', go: 'Search' })
    assert.match(r.html, /<p class="quote">Sim-quote A2: the bridge we drew on paper is the one we now cross\.<\/p>/)
    const other = await post(u, { __VIEWSTATE: state((await post(u, { __VIEWSTATE: '', __EVENTTARGET: 'author', author: 'Bram Sample', tag: '' })).html), __EVENTTARGET: '', author: 'Bram Sample', tag: 'change', go: 'Search' })
    assert.doesNotMatch(other.html, /bridge we drew/)
  } finally { await sim.close() }
})

test('다른 작가 상태 값·고치지 않은 값·태그 안 고름은 결과 없이 오류', async () => {
  const sim = await startSim()
  try {
    const u = `${sim.app}/m11/search`
    const st = state((await post(u, { __VIEWSTATE: '', __EVENTTARGET: 'author', author: 'Bram Sample', tag: '' })).html)
    const bad = await post(u, { __VIEWSTATE: st, __EVENTTARGET: '', author: 'Ada Fixture', tag: 'change', go: 'Search' })
    assert.equal(bad.status, 400); assert.match(bad.html, /id="err"/); assert.doesNotMatch(bad.html, /class="quote"/)
    const none = await post(u, { __VIEWSTATE: '', __EVENTTARGET: '', author: 'Ada Fixture', tag: 'change', go: 'Search' })
    assert.doesNotMatch(none.html, /class="quote"/)
    const noTag = await post(u, { __VIEWSTATE: state((await post(u, { __VIEWSTATE: '', __EVENTTARGET: 'author', author: 'Ada Fixture', tag: '' })).html), __EVENTTARGET: '', author: 'Ada Fixture', tag: '', go: 'Search' })
    assert.match(noTag.html, /id="err"/)
  } finally { await sim.close() }
})

test('작가를 보낸 응답은 0.5초 넘게 걸린다(기다리기가 뜻을 가짐)', async () => {
  const sim = await startSim()
  try {
    const t0 = Date.now()
    await post(`${sim.app}/m11/search`, { __VIEWSTATE: '', __EVENTTARGET: 'author', author: 'Cleo Probe', tag: '' })
    assert.ok(Date.now() - t0 >= 500, `${Date.now() - t0}ms`)
  } finally { await sim.close() }
})

test('T18 이 과제 목록에 있고, 공개 사이트 주소를 담지 않으며, 결과를 따로 fetch 로 읽어 견주고 G25 두 길(글·목록에서 읽은 값)을 쓴다', () => {
  assert.equal(typeof TASKS.T18, 'function')
  const src = fs.readFileSync(new URL('../scripts/tasks.mjs', import.meta.url), 'utf8')
  const t18 = /async T18\(d\) \{[\s\S]*?\n  \},\n/.exec(src)?.[0] ?? ''
  assert.ok(t18.length > 500)
  assert.doesNotMatch(t18, /toscrape\.com/)
  assert.doesNotMatch(t18, /'--index'/)
  assert.match(t18, /'select', '#tag', val\]/)
  assert.match(t18, /const val = m\?\.\[1\] \?\? m\?\.\[2\]/)
  assert.match(t18, /'select', '#author', 'Ada Fixture'/)
  assert.match(t18, /fetch\(url/)
})

test('compare 는 T18 을 알되 돌리지 않는다(과제 목록 TASKS 에 없음)', () => {
  const src = fs.readFileSync(new URL('../scripts/compare.mjs', import.meta.url), 'utf8')
  assert.match(src, /RUN_TASKS_ONLY = \['T18'\]/)
  assert.doesNotMatch(/const TASKS = \[[^\]]*\]/.exec(src)[0], /T18/)
})
