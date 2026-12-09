---
paths:
  - "src/vendor/**"
  - "src/main/tabs.mjs"
---
# 다리(탭 ↔ 엔진) 규칙

- `src/vendor/orca/` 11파일은 Orca v1.4.291(커밋 98bb6c1)에서 잘라 온 것이다. 파일 머리 출처 주석과 "바꾼 것" 줄을 지우지 않는다. 이 앱이 더한 줄에는 `mab:` 주석을 붙인다.
- 뺀 것(손님 탭 입력·화면 보정, 원격 입장 검사, paint hold)과 빠지면 안 되는 것은 `docs/HOW-TO-BUILD.md` 단계 1 표를 따른다. 더 가져오면 `THIRD_PARTY_NOTICES.md` 표도 고친다.
- 다리 주소는 `ws://127.0.0.1:<포트>/<64자 토큰>`. 토큰 없으면 404, Origin·다른 Host 면 403(`cdp-loopback-request-guard`). 시험: tests/bridge.test.mjs
- 숨긴 창·가려진 탭 입력: 루트 세션 `Input.*` 을 줄 세워 첫 입력 전 초점 흉내, `mousePressed` 마다 `capturePage`(cdp-ws-proxy). 탭은 `setVisible(false)` 로 숨기지 않고 겹쳐 둔 뒤 지금 탭을 맨 위로 올린다(숨기면 사진이 멈춤).
- 탭 닫기는 `tabs.beforeClose` 로 엔진 데몬 close 를 기다린 뒤 닫는다(× 와 `mab tab close` 같은 길).
- 3판 M9: `cdp-debugger-channel.mjs` 가 `Target.setAutoAttach` 답보다 앞선 자식 세션 알림을 엔진의 다음 명령 뒤로 쥐었다 낸다(최대 64개·3초, 연결 세대별 셈). 다리 약속(127.0.0.1·64자 토큰·404·Origin 403)은 그대로. 시험: tests/m9-1-*, tests/m9-6-bridge-epoch.test.mjs
