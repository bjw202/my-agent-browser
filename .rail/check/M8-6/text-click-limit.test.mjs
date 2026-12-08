// M8-6 must 5 재현(진짜 앱): `click 'text=…' --timeout 1000` 도 CSS click 처럼 머리 늦음 링크에서 1.5초 안에 nav_timeout·stopped:true. mab js 길(page.act)도 같다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { startEnv, timed } from './_app.mjs'

test('text= click(소켓 길과 mab js 길)이 이동 한도(--timeout 1000)로 1.5초 안에 끊긴다', async () => {
  const env = await startEnv('t')
  try {
    const { makeApi } = await import('../../../src/cli/script.mjs')
    const api = makeApi({ send: env.send })
    const bad = []
    for (const way of ['소켓', 'mab js']) {
      const tab = await env.open(`${env.sim.app}/slow/fast`)
      await env.run(tab, ['eval', `document.body.insertAdjacentHTML('beforeend','<a id=l href="${env.sim.app}/slow/head?ms=8000">Slow link</a>')`])
      const { r, ms } = await timed(async () => {
        if (way === '소켓') return env.run(tab, ['click', 'text=Slow link', '--timeout', '1000'])
        try { return await api.tab(tab).act('click', 'text=Slow link', '--timeout', '1000') } catch (e) { return { code: e.code, stopped: undefined, err: String(e.message) } }
      })
      const ok = ms <= 1500 && r.stopped === true && r.code === 'nav_timeout'
      if (!ok) bad.push(`${way}: ${ms}ms code=${r.code} stopped=${r.stopped} ${JSON.stringify(r).slice(0, 120)}`)
    }
    assert.deepEqual(bad, [])
  } finally { await env.stop() }
})
