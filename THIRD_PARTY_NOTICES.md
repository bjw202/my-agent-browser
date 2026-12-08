# 제3자 코드와 라이선스

이 레포는 아래 두 공개 프로젝트를 씁니다. 가져온 파일마다 머리에 출처 주석이 있습니다.

## Orca — MIT
- 저작권: Copyright (c) 2026 Lovecast Inc.
- 원본: https://github.com/stablyai/orca , 기준판 v1.4.291(커밋 98bb6c1)
- 전문: [licenses/orca-LICENSE.txt](licenses/orca-LICENSE.txt)
- 가져온 파일(`src/vendor/orca/`, TypeScript 에서 타입만 벗기고 일부 손봄):

| 이 레포 | Orca 원래 경로 |
|---|---|
| cdp-ws-proxy.mjs | src/main/browser/cdp/transport/cdp-ws-proxy.ts (손봄) |
| cdp-client-command.mjs | src/main/browser/cdp/transport/cdp-client-command.ts |
| cdp-client-response-writer.mjs | src/main/browser/cdp/transport/cdp-client-response-writer.ts |
| cdp-loopback-request-guard.mjs | src/main/browser/cdp/transport/cdp-loopback-request-guard.ts |
| cdp-synthetic-session-registry.mjs | src/main/browser/cdp/transport/cdp-synthetic-session-registry.ts |
| cdp-target-discovery.mjs | src/main/browser/cdp/transport/cdp-target-discovery.ts (손봄) |
| cdp-debugger-channel.mjs | src/main/browser/cdp/debugger/cdp-debugger-channel.ts (손봄) |
| electron-debugger-lease.mjs | src/main/browser/cdp/debugger/electron-debugger-lease.ts (손봄) |
| cdp-describe-probe-budget.mjs | src/main/browser/cdp/debugger/cdp-describe-probe-budget.ts |
| password-ax-mask.mjs | src/main/browser/cdp/snapshots/password-ax-mask.ts (손봄) |
| ws-outbound-backpressure-queue.mjs | src/shared/network/websocket/ws-outbound-backpressure-queue.ts |

## agent-browser — Apache-2.0
- 저작권: Vercel Labs (vercel-labs/agent-browser)
- 판: 0.43.0, npm 패키지 `@agent-browser/cli-darwin-arm64` 의 실행 파일을 고치지 않고 그대로 실행합니다(코드를 가져오지 않음).
- 전문: [licenses/agent-browser-LICENSE.txt](licenses/agent-browser-LICENSE.txt). 0.43.0 패키지에는 NOTICE 파일이 없어(npm 패키지 `agent-browser@0.43.0` 의 파일 목록으로 확인) 따로 옮길 고지문이 없습니다.
