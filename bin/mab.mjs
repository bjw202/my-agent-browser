#!/usr/bin/env node
// mab 실행 파일. `npm link` 하면 어디서나 mab 로 부를 수 있다.
import { main } from '../src/cli/mab.mjs'

process.exitCode = await main()
