# D-02

- D-02 앱 안의 탭을 엔진에 어떻게 이을까 — 결정: 선택함 (탭마다 토큰 붙은 127.0.0.1 다리, Orca `CdpWsProxy` 를 손봐 가져옴, 주소는 환경 변수 `AGENT_BROWSER_CDP` 로만. `--remote-debugging-port` 는 쓰지 않음) · 주인이 정함 · 깨지면: 큼
