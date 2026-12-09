// M10-3-fix: 화면 안 판정은 고정(fixed)·붙음(sticky) 요소도 화면 안이면 남긴다. 아래 고정·위 고정·sticky, 스크롤 0 과 스크롤 뒤.
import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { frontApp, sleep, snapText, startEnv } from './m9-1-env.mjs'

const paras = Array.from({ length: 40 }, (_, i) => `<p style="height:80px">para ${i} <a href="#a${i}">more${i}</a></p>`).join('')
const page = `<!doctype html><title>k</title><body style="margin:0"><div style="position:fixed;top:0;left:0"><button>TopBar</button></div><div style="position:fixed;bottom:0;left:0"><button>BottomHelp</button></div><div style="position:sticky;top:100px"><button>StickyBtn</button></div><h1>Head</h1>${paras}</body>`
let env, srv
const front0 = frontApp()
test.before(async () => {
  srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }); r.end(page) })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  env = await startEnv('f10k')
})
test.after(async () => { srv.close(); await env.stop(); assert.equal(frontApp(), front0) })

const url = () => `http://127.0.0.1:${srv.address().port}/`
test('스크롤 0: 위 고정·아래 고정·sticky 단추가 모두 남고, 화면 밖 링크는 빠진다', async () => {
  const t = await env.open(url())
  await sleep(500)
  const s = snapText(await env.run(t, ['snapshot', '-i']))
  for (const n of ['TopBar', 'BottomHelp', 'StickyBtn']) assert.match(s, new RegExp(`button "${n}"`), s)
  assert.doesNotMatch(s, /more30/, s)
})
test('스크롤 뒤: 고정·sticky 단추는 여전히 남고, 위쪽 일반 링크는 빠진다', async () => {
  const t = await env.open(url())
  await sleep(500)
  await env.run(t, ['scroll', 'down', '1500'])
  await sleep(300)
  const s = snapText(await env.run(t, ['snapshot', '-i']))
  for (const n of ['TopBar', 'BottomHelp', 'StickyBtn']) assert.match(s, new RegExp(`button "${n}"`), s)
  assert.doesNotMatch(s, /more0"/, s)
})
