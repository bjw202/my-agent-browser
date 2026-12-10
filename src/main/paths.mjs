// 앱과 mab 가 함께 쓰는 자리. 맥 기본은 ~/Library/Application Support/my-agent-browser, 시험에서는 MAB_HOME 으로 바꾼다.
import { createHash } from 'node:crypto'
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
// 기본 앱 자리만 /tmp/mab-ab-<uid>, 그 밖의 앱 자리는 자리 경로 해시 앞 10자를 붙인 다른 폴더(시작·끝 정리가 자기 자리 데몬만 보게, 감사5 must 2). MAB_ENGINE_SOCKET_DIR 가 있으면 그 값.
export function engineSocketDir(env = process.env) {
  const explicit = env.MAB_ENGINE_SOCKET_DIR?.trim()
  if (explicit) return explicit
  const base = path.join('/tmp', `mab-ab-${process.getuid?.() ?? 'u'}`)
  if (isDefaultAppHome(env)) return base
  return `${base}-${createHash('sha256').update(canonPath(mabHome(env))).digest('hex').slice(0, 10)}`
}
// 남긴 로그인(암호화된 세션 쿠키) 파일. 폴더 0700, 파일 0600 으로 쓴다.
export const loginKeepFile = (env = process.env) => path.join(mabHome(env), 'login', 'session-cookies.bin')
// 로그인 사이트 목록(호스트 이름만, D-18) 파일. 쿠키 파일 폴더(login/)와 따로 둔다.
export const loginSitesFile = (env = process.env) => path.join(mabHome(env), 'login-sites.json')
// 키보드(M11-2, G24): `ControlOrMeta` 는 맥에서 Meta(⌘), 그 밖은 Control. 운영체제 판정은 여기 한 곳에만 둔다.
export const controlOrMetaKey = (platform = process.platform) => (platform === 'darwin' ? 'Meta' : 'Control')
// 키 이름(`ControlOrMeta+Shift+a` 같은 조합 포함)에서 ControlOrMeta 낱말만 바꾼다. `+` 자체를 누르는 꼴(`ControlOrMeta++`)도 지킨다.
export const resolveControlOrMeta = (key, platform = process.platform) =>
  String(key).replace(/(^|\+)ControlOrMeta(?=\+|$)/gi, (_, lead) => lead + controlOrMetaKey(platform))
// 맥 Chromium 은 CDP 로 보낸 Meta+a 키 이벤트에 편집 명령(selectAll)이 따라오지 않으면 전체 선택을 하지 않는다(M11-2 실제 앱에서 확인). 그때만 앱이 초점 칸에 selectAll 을 한 번 더 건다. 판정은 여기 한 곳.
export const needsSelectAllAssist = (key, platform = process.platform) => platform === 'darwin' && /^Meta\+(a|KeyA)$/i.test(String(key))
// 사이트 안내(M12-5, D-17 A): <앱 자리>/sites/<이름>.md. 폴더 0700·파일 0600 이 바른 권한이다. 안내는 레포에 두지 않는다.
export const sitesDir = (env = process.env) => path.join(mabHome(env), 'sites')
// 안내 이름: 글자·숫자·-·_ 만, 첫 글자는 글자나 숫자(숨은 파일·경로 나가기 거절), 32자까지.
export const SITE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/
export const isSiteName = (name) => typeof name === 'string' && SITE_NAME_RE.test(name)
// 안내 이름 목록: 이름 꼴이 맞는 보통 파일(링크 제외)만, 폴더 자체가 링크면 없음. 글은 읽지 않으므로 관문이 필요 없다.
export function siteNames(dir = sitesDir()) {
  try {
    if (!fs.lstatSync(dir).isDirectory()) return []
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.md') && isSiteName(f.slice(0, -3)))
      .filter((f) => { try { return fs.lstatSync(path.join(dir, f)).isFile() } catch { return false } })
      .map((f) => f.slice(0, -3))
      .sort()
  } catch {
    return []
  }
}
