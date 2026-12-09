// M12-2(G31·G41): 되찾기와 작업 공간 탭 수 한도. 가짜 탭 관리자로 판정·거절·관문을 본다(앱을 띄우지 않음).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'
import { Spaces } from '../src/main/spaces.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
process.env.MAB_SPACE_IDLE_MS = '150'
process.env.MAB_SPACE_MAX_TABS = '3'

function fakeTabs(extra = {}) {
  const tabs = new Map()
  let n = 1
  return {
    async create({ url, owner = null, space = null, openedBy = 'agent', opener = null, title = '' }) {
      const t = { id: `t${n++}`, url, title, owner, space, openedBy, ...(opener ? { opener } : {}) }
      tabs.set(t.id, t)
      return { ...t }
    },
    async close(id) { return tabs.delete(id) },
    list: () => [...tabs.values()].map((t) => ({ ...t })),
    get: (id) => tabs.get(id) ?? null,
    assign(id, f) { Object.assign(tabs.get(id), f); return true },
    endpointOf: () => null,
    raw: tabs,
    ...extra,
  }
}
const setup = (extra) => {
  const tabs = fakeTabs(extra)
  const spaces = new Spaces(tabs)
  const h = createHandler({ tabs, engine: {}, spaces })
  return { tabs, spaces, h }
}
const listOf = async (h) => (await h({ op: 'space-reclaim' })).data.reclaimable

test('끊긴 작업 공간의 탭 둘을 새 에이전트가 목록에서 보고 한 번에 받는다', async () => {
  const { tabs, h } = setup()
  await h({ op: 'space-create', name: '옛 일' })
  await h({ op: 'tab-create', url: 'http://127.0.0.1/a', space: 's1' })
  assert.deepEqual(await listOf(h), [], '막 쓴 작업 공간은 목록에 없다')
  await sleep(250)
  const list = await listOf(h)
  assert.deepEqual(list.map((c) => [c.tab, c.space, c.reason]), [['t1', 's1', '주인 없음'], ['t2', 's1', '주인 없음']])
  await h({ op: 'space-create', name: '새 일' }) // s2, t3
  const got = await h({ op: 'space-reclaim', ids: ['s1'], into: 's2' })
  assert.equal(got.ok, true, got.error)
  assert.deepEqual(got.data.tabs, ['t1', 't2'])
  assert.deepEqual(tabs.list().map((t) => [t.id, t.space]), [['t1', 's2'], ['t2', 's2'], ['t3', 's2']])
  assert.deepEqual((await h({ op: 'space-list' })).data.spaces.map((s) => s.id), ['s2'], '빈 옛 작업 공간은 사라진다')
  assert.deepEqual(await listOf(h), [])
})

test('돌고 있는 명령이 있는 작업 공간은 시간이 지나도 주인 있음', async () => {
  let release
  const hold = new Promise((r) => (release = r))
  const { h, spaces } = setup({ humanTurnOf: () => ({ reason: 'handoff' }), waitHuman: () => hold.then(() => ({ status: 'done', before: '', after: '' })) })
  await h({ op: 'space-create', name: '기다림' }) // t1
  const waiting = h({ op: 'wait-human', tab: 't1' })
  await sleep(400)
  assert.equal(spaces.abandoned('s1'), false, '명령이 도는 동안은 살아 있다')
  assert.deepEqual(await listOf(h), [])
  release()
  await waiting
  assert.equal(spaces.abandoned('s1'), false, '끝난 직후가 마지막 활동')
  await sleep(250)
  assert.equal(spaces.abandoned('s1'), true)
})

test('finish --keep 탭은 "끝냄" 으로 목록에 끼고 받을 수 있다, 사람 탭·사람이 받아 쓴 탭은 아니다', async () => {
  const { tabs, h } = setup()
  await tabs.create({ url: 'about:blank', openedBy: 'human' }) // t1: 처음부터 사람 탭
  await tabs.create({ url: 'about:blank', openedBy: 'human' }) // t2: 사람이 연 탭, 받아 쓸 것
  await h({ op: 'space-create', name: 'A' }) // s1, t3
  await h({ op: 'tab-create', url: 'http://127.0.0.1/k', space: 's1' }) // t4
  await h({ op: 'tab-adopt', tab: 't2', space: 's1' })
  const fin = await h({ op: 'space-finish', space: 's1', keep: ['t4', 't2'] })
  assert.equal(fin.ok, true, fin.error)
  const list = await listOf(h)
  assert.deepEqual(list.map((c) => [c.tab, c.space, c.reason]), [['t4', 's1', '끝냄']])
  for (const id of ['t1', 't2']) {
    const r = await h({ op: 'space-reclaim', ids: [id], into: 's2' })
    assert.equal(r.ok, false)
  }
  await h({ op: 'space-create', name: 'B' }) // s2
  for (const id of ['t1', 't2']) {
    const r = await h({ op: 'space-reclaim', ids: [id], into: 's2' })
    assert.deepEqual([r.ok, r.code], [false, 'not_reclaimable'], `사람 탭 ${id}`)
    assert.match(r.error, /mab space reclaim/)
  }
  const ok = await h({ op: 'space-reclaim', ids: ['t4'], into: 's2' })
  assert.equal(ok.ok, true, ok.error)
  assert.equal(tabs.get('t4').space, 's2')
  assert.equal(tabs.get('t4').openedBy, 'human', '끝낼 때 사람에게 돌려주는 규칙은 그대로(닫히지 않음)')
  assert.deepEqual(await listOf(h), [])
})

test('살아 있는 남의 작업 공간 탭은 목록에 없고 받기는 not_reclaimable', async () => {
  const { h } = setup()
  await h({ op: 'space-create', name: '남' }) // s1,t1
  await h({ op: 'space-create', name: '나' }) // s2,t2
  assert.deepEqual(await listOf(h), [])
  for (const ids of [['t1'], ['s1']]) {
    const r = await h({ op: 'space-reclaim', ids, into: 's2' })
    assert.deepEqual([r.ok, r.code], [false, 'not_reclaimable'])
  }
  assert.equal((await h({ op: 'tab-adopt', tab: 't1', space: 's2' })).ok, false, '기존 adopt 거절은 그대로')
})

test('목록의 제목·주소와 거절 글에 든 관문 표본은 가려진다', async () => {
  const { tabs, h } = setup({ lastSecretsOf: () => ['PW-SAMPLE-ZZ9'] })
  await h({ op: 'space-create', name: 'S' })
  tabs.raw.get('t1').title = '환영 PW-SAMPLE-ZZ9 님'
  tabs.raw.get('t1').url = 'http://127.0.0.1/x?ticket=TICKETSAMPLE12345'
  await sleep(250)
  const list = await listOf(h)
  const text = JSON.stringify(list)
  assert.equal(list.length, 1)
  assert.ok(!text.includes('PW-SAMPLE-ZZ9') && !text.includes('TICKETSAMPLE12345'), text)
  assert.match(text, /가림/)
  // 한도 거절에 든 닫을 탭 제목도 같은 관문
  await h({ op: 'tab-create', url: 'about:blank', space: 's1' })
  tabs.raw.get('t2').title = '두번째 PW-SAMPLE-ZZ9'
  await h({ op: 'tab-create', url: 'about:blank', space: 's1' })
  const lim = await h({ op: 'tab-create', url: 'about:blank', space: 's1' })
  assert.ok(!JSON.stringify(lim).includes('PW-SAMPLE-ZZ9'), JSON.stringify(lim))
})

test('탭 수 한도: 한도 안은 그대로, 넘으면 tab_limit 한 줄과 닫을 탭 목록, 받기도 같은 거절', async () => {
  const { tabs, h } = setup()
  await h({ op: 'space-create', name: '꽉' }) // s1: t1
  assert.equal((await h({ op: 'tab-create', url: 'about:blank', space: 's1' })).ok, true)
  assert.equal((await h({ op: 'tab-create', url: 'about:blank', space: 's1' })).ok, true) // 3개 = 한도
  tabs.raw.get('t2').title = '닫을 거'
  const lim = await h({ op: 'tab-create', url: 'about:blank', space: 's1' })
  assert.deepEqual([lim.ok, lim.code], [false, 'tab_limit'])
  assert.ok(!lim.error.includes('\n'))
  assert.match(lim.error, /한도 3개/)
  assert.match(lim.error, /t2 "닫을 거"/)
  assert.equal(tabs.list().length, 3, '탭이 만들어지지 않았다')
  // 사람 탭 받기도 한도를 넘기면 거절
  await tabs.create({ url: 'about:blank', openedBy: 'human' })
  const ad = await h({ op: 'tab-adopt', tab: 't4', space: 's1' })
  assert.deepEqual([ad.ok, ad.code], [false, 'tab_limit'])
  assert.equal(tabs.get('t4').space, null)
  // 작업 공간 밖 탭은 범위 밖
  for (let i = 0; i < 4; i++) assert.equal((await h({ op: 'tab-create', url: 'about:blank' })).ok, true)
})

test('되찾기로 받아 한도를 넘기는 것도 tab_limit, 그때 아무 탭도 옮기지 않는다', async () => {
  const { tabs, h } = setup()
  await h({ op: 'space-create', name: 'old' })
  await h({ op: 'tab-create', url: 'about:blank', space: 's1' })
  await h({ op: 'tab-create', url: 'about:blank', space: 's1' }) // s1: 3개
  await sleep(250)
  await h({ op: 'space-create', name: 'new' }) // s2: 1개
  await h({ op: 'tab-create', url: 'about:blank', space: 's2' }) // 2개
  const r = await h({ op: 'space-reclaim', ids: ['s1'], into: 's2' })
  assert.deepEqual([r.ok, r.code], [false, 'tab_limit'])
  assert.deepEqual(tabs.list().filter((t) => t.space === 's1').length, 3)
})
