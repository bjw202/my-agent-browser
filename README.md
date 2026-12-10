# my-agent-browser

맥용 작은 단독 브라우저와, 에이전트(Claude Code·Codex)가 조종하는 명령줄 도구 `mab`. 엔진은 agent-browser 0.43.0(Apache-2.0)을 그대로 쓰고, 탭을 엔진에 잇는 다리는 Orca(MIT)에서 잘라 왔다. 출처와 라이선스: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## 쓰는 법 세 줄

```
npm install && npm start      # 앱(창)을 띄운다
node bin/mab.mjs skill        # 에이전트용 안내(약 6KB). 에이전트에게 이것만 읽힌다
node bin/mab.mjs js -e 'const s = await newSpace("일"), p = s.tab; await p.goto("https://quotes.toscrape.com/"); console.log(s.id, await p.title())'
```

`mab js` 는 스크립트 한 번에 열기·누르기·읽기를 몰아 한다(표준 입력이나 파일도 됨). 끝나면 `mab space finish s1`. 한 줄 명령도 된다: `mab --tab t2 get title` (--tab 은 꼭 적는다).

`npm link` 하면 `mab` 로 바로 부를 수 있다. 전체 도움말은 `mab --help`.

## 따라 만들기

[docs/HOW-TO-BUILD.md](docs/HOW-TO-BUILD.md) — 비개발자도 따라 할 수 있는 순서와, 왜 이렇게 만들었는지.

## 다음에 할 일

[docs/NEXT.md](docs/NEXT.md) — Windows, 로그인 유지·프로필, 서명된 앱 만들기 같은 다음 판 후보.

## 알려진 한계

- 멈춘 이동 뒤 엔진 데몬을 강제로 끌 때 pid 를 두 번 확인하지만(시작 시각 포함 글이 같을 때만 신호), 확인과 신호 사이에 번호가 다시 쓰이는 짧은 틈이 남는다. 다음 판에 엔진 쪽 정리 방식부터 설계한다(docs/NEXT.md). 두 확인 사이에 같은 초에 같은 명령·환경으로 뜬 프로세스가 번호를 이어 쓰면 가리지 못하고, pid 파일에 데몬 시작 시각이 없어 첫 확인 전 바뀐 경우도 가리지 못한다.
- 엔진 실행 폴더(감사7 설계): 앱은 시작할 때마다 엔진 바탕 폴더(최대 56바이트) 아래 새 `r-…` 폴더(0700)를 만들어 데몬을 거기에만 두고, 위치·dev·ino 를 앱 자리의 `engine-run-dir`(0600)에 적는다. 다음 시작은 그 기록이 맞을 때만 그 폴더 하나를 정리하고(이름으로 형제 폴더를 훑지 않음), 끝날 때 그 폴더에 데몬 흔적(.pid·.sock)이 없을 때만 폴더와 기록을 지운다(남았으면 두고 가 다음 시작이 치움). 임시 앱은 바탕 폴더를 훑지 않고 주인 엔진 폴더와 같거나 그 아래 경로를 쓰지 않으며(거절), 기본 앱 자리만 옛 판이 바탕 바로 아래 남긴 데몬을 한 번 정리한다. 같은 사용자의 다른 프로그램이 일부러 폴더를 바꿔치기하는 것은 약속 밖이다(셸 직접 접근과 같은 선).
- 맥에서 앱 자리 경로를 대소문자 없이 견준다. 대소문자를 구별하는 볼륨에서 대소문자만 다른 두 자리는 같은 자리로 본다(기본 맥 볼륨은 구별하지 않음).
