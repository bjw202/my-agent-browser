// M10-7 must 8 (주인 결정 "모든 넣기를 한 자리에서"): 값을 넣는 모든 명령은 엔진에 보내기 직전 한 자리(frames 의 rawRun)에서 대상 칸을 확인한 뒤에만 엔진에 간다.
// ① commands 가 내놓은 넣기 명령 목록(INPUT_COMMAND_SAMPLES) 전체를 createHandler 로 돌려, 엔진에 입력이 가기 바로 앞에 확인(엔진 get attr type 또는 탭 passwordInfo)이 있었음을 본다.
// ② 같은 목록을 createFrameLink 에 직접 넣고 확인이 "비밀번호 칸·모름"이라 답하게 해 엔진 입력이 0번임을 본다(commands 의 앞 단계 확인을 거치지 않으므로 이 자리 하나의 몫이다).
// ③ 모르는 새 종류의 넣기 명령은 닫힌 채 시작한다(엔진 0번). ④ 바뀐 꼴(text=·loc=role·>> nth·화면 밖 재시도)도 확인 뒤에 간다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler, INPUT_COMMAND_SAMPLES, inputKind } from '../src/main/commands.mjs'
import { createFrameLink } from '../src/main/frames.mjs'

const EP = `ws://127.0.0.1:49230/${'e'.repeat(64)}`
const isInputSend = (args) => inputKind(args) !== null
const isVerify = (e) => e === 'probe' || (Array.isArray(e) && e[0] === 'get' && e[1] === 'attr' && e[3] === 'type')

function rig({ pw = false, failFirstWith = null } = {}) {
  const events = [] // 'probe' | 엔진 인자
  let failed = false
  const engine = {
    run: async (id, ep, args) => {
      events.push(args)
      if (args[0] === 'get' && args[1] === 'attr' && args[3] === 'type') return { success: true, data: { value: pw ? 'password' : 'text' } }
      if (failFirstWith && !failed && isInputSend(args)) { failed = true; return { success: false, error: failFirstWith } }
      return { success: true, data: {} }
    },
    killDaemon: async () => {},
  }
  const tabs = {
    get: () => ({}), endpointOf: () => EP, list: () => [], dialogOf: () => null, urlOf: () => 'http://x/', docGenOf: () => 1, frameHeadsOf: () => [],
    passwordInfo: async () => (events.push('probe'), { count: pw ? 1 : 0, values: [], focused: pw, frames: [] }),
    sawPasswordOf: () => false,
    focusPlainOf: async () => !pw,
  }
  return { events, engine, tabs }
}
const sendsOf = (events) => events.filter((e) => Array.isArray(e) && isInputSend(e))

test('① 넣기 명령 목록 전체: 엔진 입력 바로 앞에 확인이 있다(createHandler 로)', async () => {
  for (const sample of INPUT_COMMAND_SAMPLES) {
    const { events, engine, tabs } = rig()
    const h = createHandler({ tabs, engine, settleMs: 0 })
    const r = await h({ op: 'run', tab: 't1', args: sample })
    assert.equal(r.ok, true, `${sample.join(' ')}: ${JSON.stringify(r).slice(0, 200)}`)
    const at = events.findIndex((e) => Array.isArray(e) && isInputSend(e))
    assert.ok(at > 0, `${sample.join(' ')}: 엔진 입력이 안 감 ${JSON.stringify(events)}`)
    assert.ok(isVerify(events[at - 1]), `${sample.join(' ')}: 입력 바로 앞이 확인이 아님 → ${JSON.stringify(events[at - 1])}`)
  }
})

test('② 같은 목록을 rawRun 한 자리에 직접 넣으면(앞 단계 확인 없이) 비밀번호 칸·모름일 때 엔진 입력 0번', async () => {
  for (const mode of ['password', 'unknown']) {
    for (const sample of INPUT_COMMAND_SAMPLES) {
      const { events, engine, tabs } = rig({ pw: mode === 'password' })
      if (mode === 'unknown') {
        tabs.passwordInfo = async () => null // 못 읽음
        const base = engine.run
        engine.run = async (id, ep, args, o) => (args[0] === 'get' && args[1] === 'attr' ? { success: false, error: 'boom' } : base(id, ep, args, o))
      }
      const link = createFrameLink({ engine, tabs, inputKind })
      const r = await link.run('t1', EP, sample, { deadline: Date.now() + 5000 })
      assert.equal(sendsOf(events).length, 0, `${mode} ${sample.join(' ')}: 엔진 입력이 감 ${JSON.stringify(events)}`)
      assert.equal(r.success, false, `${mode} ${sample.join(' ')}: ${JSON.stringify(r).slice(0, 160)}`)
    }
  }
})

test('③ 모르는 새 종류의 넣기 명령은 거절(엔진 0번)', async () => {
  const { events, engine, tabs } = rig()
  const link = createFrameLink({ engine, tabs, inputKind: (a) => (a[0] === 'newinput' ? 'newkind' : null) })
  const r = await link.run('t1', EP, ['newinput', 'x'], { deadline: Date.now() + 5000 })
  assert.equal(r.success, false)
  assert.equal(events.filter((e) => Array.isArray(e) && e[0] === 'newinput').length, 0)
})

test('④ 바뀐 꼴(text=·loc=role·>> nth·화면 밖 재시도)도 확인 뒤에 엔진에 간다', async () => {
  const cases = [
    { args: ['fill', 'text=Name', 'abc'] },
    { args: ['fill', 'loc=role:textbox[name="Name"]', 'abc'] },
    { args: ['fill', '#t >> nth=1', 'abc'] },
    { args: ['fill', '#t', 'abc'], failFirstWith: 'Element is outside the viewport', sends: 2 },
  ]
  for (const c of cases) {
    const { events, engine, tabs } = rig({ failFirstWith: c.failFirstWith })
    const h = createHandler({ tabs, engine, settleMs: 0 })
    await h({ op: 'run', tab: 't1', args: c.args })
    const idx = events.map((e, i) => (Array.isArray(e) && isInputSend(e) ? i : -1)).filter((i) => i >= 0)
    assert.ok(idx.length >= 1, `${c.args.join(' ')}: 입력이 안 감 ${JSON.stringify(events)}`)
    if (c.sends) assert.equal(idx.length, c.sends, `재시도 포함 ${c.sends}회여야 함: ${JSON.stringify(events)}`)
    for (const i of idx) assert.ok(isVerify(events[i - 1]), `${c.args.join(' ')}: 입력 ${i} 바로 앞이 확인이 아님 → ${JSON.stringify(events[i - 1])}`)
  }
})
