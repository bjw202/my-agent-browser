// 앱과 mab 가 함께 쓰는 자리. 맥 기본은 ~/Library/Application Support/my-agent-browser, 시험에서는 MAB_HOME 으로 바꾼다.
import os from 'node:os'
import path from 'node:path'

export const APP_NAME = 'my-agent-browser'

export function mabHome(env = process.env) {
  return env.MAB_HOME?.trim() || path.join(os.homedir(), 'Library', 'Application Support', APP_NAME)
}
// 앱 안 소켓 서버 주소(유닉스 소켓). 폴더를 0700 으로 만들어 나 말고는 못 붙는다.
export const socketPath = (env = process.env) => path.join(mabHome(env), 'mab.sock')
// agent-browser 데몬 소켓을 모아 두는 폴더. 사용자의 다른 agent-browser 세션과 섞이지 않게 이 앱 몫만 따로 둔다.
// 맥 유닉스 소켓 경로는 104바이트를 넘으면 안 되므로 짧은 /tmp 아래에 사용자 번호로 둔다.
export const engineSocketDir = (env = process.env) =>
  env.MAB_ENGINE_SOCKET_DIR?.trim() || path.join('/tmp', `mab-ab-${process.getuid?.() ?? 'u'}`)
// 남긴 로그인(암호화된 세션 쿠키) 파일. 폴더 0700, 파일 0600 으로 쓴다.
export const loginKeepFile = (env = process.env) => path.join(mabHome(env), 'login', 'session-cookies.bin')
