---
paths:
  - "src/main/main.mjs"
  - "src/main/login-keep.mjs"
  - "src/main/paths.mjs"
  - "checks/**"
---
# 앱 켜기·끄기와 로그인 유지 규칙

- 켜기 순서(startService): 지난 실행 폴더(기록 dev·ino 가 맞을 때만) sweep·삭제 → 기본 앱 자리만 바탕 폴더 sweep → 새 실행 폴더·기록 → 남긴 로그인 되살리기(첫 탭 전) → 쿠키 변화 듣기 → 소켓 서버. 시험·확인은 늘 임시 `MAB_HOME`·`MAB_ENGINE_SOCKET_DIR` 로 띄운다(주인 앱 자리와 키체인 항목을 섞지 않게).
- 끄기: 창 닫기·SIGTERM·SIGINT 모두 before-quit 정리 길(로그인 flush → 탭 데몬 close → 실행 폴더 sweep → 데몬 흔적(.pid·.sock)이 없을 때만 실행 폴더·기록 삭제 → 서버 닫기)을 한 번만, 10초 한도. 크로미움이 첫 신호 뒤 자기 처리기를 떼므로 정리 동안 신호 처리기를 다시 건다. 정리 뒤에는 `tabs.beforeClose` 를 비워 창이 닫힐 때 데몬을 다시 띄우지 않는다. 시험: tests/m5-1-sigterm-twice.test.mjs
- login-keep(D-11)은 Electron·운영체제를 모른다: 쿠키 저장소·암호화(available/encrypt/decrypt)·파일 자리·기록 함수를 받는다. 남기는 것은 `session: true` 쿠키만, 0개면 파일 지움, 임시 파일에 쓰고 이름 바꾸기, 기록에는 개수만. 첫 변화는 곧바로·이어지는 변화는 2초 모아 최대 10초. 시험: tests/login-keep.test.mjs, tests/m5-4-review.test.mjs
- `mab login forget`(commands 의 login-forget): 파일·임시 파일 지우고 그 실행 동안 안 남김, 열린 탭 쿠키는 그대로, 지우기 실패면 실패로 답함. 시험: tests/login-forget.test.mjs
- 바깥 정답 `checks/T-04.mjs`(verify): 제품 앱을 두 번 띄워 껐다 켠 뒤 업무 첫 화면과 남은 데몬 0. 안 꺼지면 SIGKILL.
- Electron 자료 폴더(userData): `paths.electronUserDataDir()` — 기본 앱 자리면 null(Electron 기본 자리 그대로), 아니면 `<앱 자리>/electron`. main 은 null 이 아닐 때만 `app.setPath('userData', …)`. 임시 자리 앱이 주인 앱의 "한 번에 하나" 잠금과 부딪히지 않게. 시험: .rail/check/M12-audit6/b
