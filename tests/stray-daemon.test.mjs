// M0-2 확인이 찾은 재현 시험(.rail/check/M0-2/stray-daemon.test.mjs)을 옮김: 다리 없는 탭 명령이 데몬을 남기지 않는다.
// 탭이 아직 다리가 없을 때(endpoint null) 명령이 들어오면 데몬 세션이 생기고, 그 탭을 닫아도(close 에 주소 '') 세션이 남는지 본다.
// 앱 없이 엔진만 쓴다(Electron 불필요).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { Engine } from '../src/main/engine.mjs'

test('다리 없는 탭에 명령을 보낸 뒤 닫아도 그 탭 데몬은 0 이어야 한다', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-'))
  const eng = new Engine({ home: path.join(base, 'h'), socketDir: path.join(base, 's'), runId: 'chk' })
  try {
    const r = await eng.run('t1', null, ['get', 'title']) // tabs.endpointOf 가 만드는 값: 다리 붙기 전엔 null
    await eng.close('t1', null)
    const list = await (await import('node:child_process')).execFileSync(
      (await import('../src/main/engine.mjs')).engineBinary(), ['session', 'list', '--json'], { env: eng.env }
    )
    const sessions = JSON.parse(list).data.sessions
    assert.deepEqual(sessions.filter((s) => s.includes('-t1')), [], `남은 세션: ${sessions} (run 결과: ${r.error})`)
  } finally {
    await eng.sweep()
  }
})
