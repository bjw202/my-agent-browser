// M9-1 시험 전용 시작점: 제품 앱(src/main/main.mjs)을 그대로 띄우되, 엔진이 낸 snapshot 원문(앱 응답 관문 앞)을 임시 앱 자리의 파일에 덧붙여 적는다.
// 시험 모드(MAB_TEST_MODE=1)·임시 MAB_HOME 일 때만 켜진다. 제품 코드는 안 바꾼다. 적는 글에서 다리 주소(ws://…)는 가린다.
import fs from 'node:fs'
import path from 'node:path'

if (process.env.MAB_TEST_MODE === '1' && process.env.MAB_HOME) {
  const { Engine } = await import('../src/main/engine.mjs')
  const file = path.join(process.env.MAB_HOME, 'raw-engine.jsonl')
  const run = Engine.prototype.run
  Engine.prototype.run = async function (tabId, endpoint, args, opts) {
    const r = await run.call(this, tabId, endpoint, args, opts)
    if (args[0] === 'snapshot') {
      const line = JSON.stringify({ tab: tabId, args, success: r.success, data: r.data, error: r.error }).replace(/wss?:\/\/[^\s"'\\]+/g, 'ws://…')
      fs.appendFileSync(file, line + '\n', { mode: 0o600 })
    }
    return r
  }
}
await import('../src/main/main.mjs')
