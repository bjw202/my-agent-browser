// M11-7 시험 전용 시작점(시험 파일 아님): 제품 앱(src/main/main.mjs)을 그대로 띄우되, 엔진에 간 select 명령을 임시 앱 자리의 파일에 적는다(엔진 select 횟수를 세려고).
// 시험 모드(MAB_TEST_MODE=1)·임시 MAB_HOME 일 때만 켜진다. 제품 코드는 안 바꾼다. 다리 주소는 적지 않는다.
import fs from 'node:fs'
import path from 'node:path'

if (process.env.MAB_TEST_MODE === '1' && process.env.MAB_HOME) {
  const { Engine } = await import('../../../src/main/engine.mjs')
  const file = path.join(process.env.MAB_HOME, 'raw-select.jsonl')
  const run = Engine.prototype.run
  Engine.prototype.run = async function (tabId, endpoint, args, opts) {
    if (args[0] === 'select') fs.appendFileSync(file, JSON.stringify({ tab: tabId, args }) + '\n', { mode: 0o600 })
    return run.call(this, tabId, endpoint, args, opts)
  }
}
await import('../../../src/main/main.mjs')
