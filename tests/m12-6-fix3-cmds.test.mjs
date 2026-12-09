// M12-6-fix3 재현: (가) 작업 공간·탭을 주소와 함께 만들다 실패하면 쓸 수 없는 작업 공간·탭이 남고 답이 영어 한 낱말 engine_error 였다.
// 오래 not_ready 인 탭에는 다음 할 일(닫고 새로 열기)이 없었다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from '../src/main/commands.mjs'

function fakeTabs({ failCreate = false } = {}) {
  const tabs = new Map()
  let n = 1
  return {
    async create({ url, owner = null, space = null, openedBy = 'agent' }) {
      if (failCreate) throw new Error('탭 다리를 붙이지 못했습니다')
      const t = { id: `t${n++}`, url, owner, space, openedBy }
      tabs.set(t.id, t)
      return { ...t }
    },
    async close(id) { return tabs.delete(id) },
    list: () => [...tabs.values()].map((t) => ({ ...t })),
    get: (id) => tabs.get(id) ?? null,
    assign(id, f) { Object.assign(tabs.get(id), f); return true },
    endpointOf: () => null,
  }
}

test('작업 공간 만들기가 탭 단계에서 실패하면 빈 작업 공간이 남지 않고 [code]+다시 하는 법 한 줄', async () => {
  const h = createHandler({ tabs: fakeTabs({ failCreate: true }), engine: {} })
  const r = await h({ op: 'space-create', name: '일', url: 'http://127.0.0.1:9/' })
  assert.equal(r.ok, false)
  assert.equal(r.code, 'tab_open_failed')
  assert.ok(!r.error.includes('\n') && /다시/.test(r.error), r.error)
  const l = await h({ op: 'space-list' })
  assert.deepEqual(l.data.spaces, [], '쓸 수 없는 작업 공간이 남음')
})

test('작업 공간 안 탭 만들기·그냥 탭 만들기가 실패해도 같은 한 줄 오류', async () => {
  const tabs = fakeTabs()
  const h = createHandler({ tabs, engine: {} })
  const sp = (await h({ op: 'space-create', name: 'a' })).data.space
  const real = tabs.create
  tabs.create = async () => { throw new Error('탭 다리를 붙이지 못했습니다') }
  for (const req of [{ op: 'tab-create', space: sp, url: 'http://127.0.0.1:9/' }, { op: 'tab-create', url: 'http://127.0.0.1:9/' }]) {
    const r = await h(req)
    assert.equal(r.code, 'tab_open_failed')
    assert.ok(!r.error.includes('\n') && /다시/.test(r.error), r.error)
  }
  tabs.create = real
})

test('not_ready 가 몇 초 넘게 이어진 탭의 답에는 닫고 새로 열라는 다음 할 일이 붙는다', async () => {
  process.env.MAB_NOT_READY_HINT_MS = '40'
  try {
    const tabs = fakeTabs()
    const h = createHandler({ tabs, engine: {} })
    const sp = await h({ op: 'space-create', name: 'b' })
    const id = sp.data.tab
    const first = await h({ op: 'run', tab: id, args: ['snapshot'] })
    assert.equal(first.code, 'not_ready')
    assert.ok(!/닫고/.test(first.error), '처음부터 닫으라고 하면 안 됨')
    await new Promise((r) => setTimeout(r, 90))
    const later = await h({ op: 'run', tab: id, args: ['snapshot'] })
    assert.equal(later.code, 'not_ready')
    assert.ok(/닫고/.test(later.error) && /tab close/.test(later.error), later.error)
  } finally {
    delete process.env.MAB_NOT_READY_HINT_MS
  }
})
