#!/usr/bin/env node
// mab 실행 파일. `npm link` 하면 어디서나 mab 로 부를 수 있다.
import { main } from '../src/cli/mab.mjs'

const code = await main()
// 한도를 넘긴 스크립트의 남은 타이머·진행 중 요청이 프로세스를 붙잡지 않게, 출력을 비운 뒤 곧바로 끝낸다.
const drain = (s) => new Promise((r) => (s.write('', r)))
await Promise.all([drain(process.stdout), drain(process.stderr)])
process.exit(code)
