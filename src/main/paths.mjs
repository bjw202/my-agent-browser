// 앱과 mab 가 함께 쓰는 자리. 맥 기본은 ~/Library/Application Support/my-agent-browser, 시험에서는 MAB_HOME 으로 바꾼다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const APP_NAME = 'my-agent-browser'

export const defaultMabHome = () => path.join(os.homedir(), 'Library', 'Application Support', APP_NAME)
export function mabHome(env = process.env) {
  return env.MAB_HOME?.trim() || defaultMabHome()
}
// 경로 견주기용: 절대 경로로 풀고(.. 정리, 끝 빗금 없앰), 없는 뒷부분은 두고 있는 앞부분만 심볼릭 링크를 푼다. 맥은 대소문자를 가리지 않는다.
export function canonPath(p) {
  let cur = path.resolve(p)
  const rest = []
  for (;;) {
    try {
      cur = fs.realpathSync(cur)
      break
    } catch {
      const up = path.dirname(cur)
      if (up === cur) break
      rest.unshift(path.basename(cur))
      cur = up
    }
  }
  const full = path.join(cur, ...rest)
  return process.platform === 'darwin' ? full.toLowerCase() : full
}
// 시험 모드(도우미 입력·사람 차례 통과가 열리는 모드) = MAB_TEST_MODE=1 이고 앱 자리가 기본 자리와 다를 때만(M7-3).
// 주인이 쓰는 앱이 환경 변수를 물려받아도 기본 자리면 시험 모드가 아니다. home 은 기본 자리 계산에 쓸 홈 폴더(함수 시험용).
// MAB_TEST_AS_OWNER_HOME=1 은 시험 모드를 "끄기만" 하는 변수다: "기본 앱 자리로 뜬 앱"을 임시 자리에서 흉내 내는 시험이 쓴다.
// 기본 자리 경로를 바꾸는 변수는 일부러 없다 — 그런 변수는 주인 앱을 시험 모드로 만들 수 있어 판정이 느슨해진다.
export function isTestProfile(env = process.env, home = os.homedir()) {
  if (env.MAB_TEST_MODE !== '1' || env.MAB_TEST_AS_OWNER_HOME === '1') return false
  const def = path.join(home, 'Library', 'Application Support', APP_NAME)
  const mine = env.MAB_HOME?.trim() || def
  return canonPath(mine) !== canonPath(def)
}
// 앱 자리가 기본 자리인가(MAB_HOME 없음 또는 기본 자리와 같음). home 은 기본 자리 계산에 쓸 홈 폴더(함수 시험용).
export function isDefaultAppHome(env = process.env, home = os.homedir()) {
  const def = path.join(home, 'Library', 'Application Support', APP_NAME)
  const mine = env.MAB_HOME?.trim() || def
  return canonPath(mine) === canonPath(def)
}
// 맥 키체인: 표지(MAB_TEST_MODE=1 또는 MAB_QUIET=1)가 있고 앱 자리가 기본 자리가 아닐 때만 흉내 키체인을 쓴다.
// 기본 자리면 표지가 물려와도 진짜 키체인이다(주인의 앱 — 시험 모드도 아니다). MAB_HOME 만 준 경우(주인의 데모 등)도 진짜 키체인. 맥 가정은 여기에만 둔다.
export function needsMockKeychain(env = process.env, platform = process.platform, home = os.homedir()) {
  if (platform !== 'darwin') return false
  if (env.MAB_TEST_MODE !== '1' && env.MAB_QUIET !== '1') return false
  return !isDefaultAppHome(env, home)
}
// 앱 안 소켓 서버 주소(유닉스 소켓). 폴더를 0700 으로 만들어 나 말고는 못 붙는다.
export const socketPath = (env = process.env) => path.join(mabHome(env), 'mab.sock')
// agent-browser 데몬 소켓을 모아 두는 폴더. 사용자의 다른 agent-browser 세션과 섞이지 않게 이 앱 몫만 따로 둔다.
// 맥 유닉스 소켓 경로는 104바이트를 넘으면 안 되므로 짧은 /tmp 아래에 사용자 번호로 둔다.
export const engineSocketDir = (env = process.env) =>
  env.MAB_ENGINE_SOCKET_DIR?.trim() || path.join('/tmp', `mab-ab-${process.getuid?.() ?? 'u'}`)
// 남긴 로그인(암호화된 세션 쿠키) 파일. 폴더 0700, 파일 0600 으로 쓴다.
export const loginKeepFile = (env = process.env) => path.join(mabHome(env), 'login', 'session-cookies.bin')
// 로그인 사이트 목록(호스트 이름만, D-18) 파일. 쿠키 파일 폴더(login/)와 따로 둔다.
export const loginSitesFile = (env = process.env) => path.join(mabHome(env), 'login-sites.json')
