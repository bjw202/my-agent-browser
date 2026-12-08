// 시험 도우미(사람 몫): 사람이 앱 창에서 하는 로그인 치기를 시험에서 대신한다.
// 앱이 MAB_TEST_MODE=1 로 떠 있을 때만 통한다(아니면 앱이 비밀번호 칸 채우기를 거절한다). 에이전트용 안내(mab --help, mab skill)에는 없다.
// 비밀번호는 명령줄 인자로 보내지 않고 앱이 탭 디버거로 넣는다. 이 파일은 비밀번호를 출력하지 않는다.
import { send } from '../src/cli/mab.mjs'

export class HelperRefused extends Error {
  name = 'HelperRefused'
}

// 거절 까닭을 구별해 알린다: 127.0.0.1 밖 쪽이라서(앱이 그렇게 답함) / 시험 모드가 아니라서(MAB_TEST_MODE 없음, 기본 앱 자리 포함)
const refusal = (res) => (/127\.0\.0\.1/.test(String(res.error ?? '')) ? '시험 도우미는 127.0.0.1 밖 쪽에는 쓰지 않습니다' : '앱이 시험 모드가 아닙니다(MAB_TEST_MODE=1 이 아니거나 기본 앱 자리로 떠 있음)')

// 칸 하나 채우기: 성공이면 true, 시험 모드가 아니라서 거절되면 HelperRefused, 그 밖의 실패는 Error
export async function helperFill(tab, selector, text, { sendFn = send } = {}) {
  const res = await sendFn({ op: 'run', tab, args: ['fill', selector, text], helper: true })
  if (res.ok) return true
  if (res.code === 'secret_input') throw new HelperRefused(refusal(res))
  throw new Error(String(res.error ?? '시험 도우미 실패').split('\n')[0])
}

// 로그인 치기: 아이디 칸·비밀번호 칸을 채우고 단추를 누른다(submit 이 false 면 누르지 않고, 'enter' 면 Enter 키로 제출).
export async function login(tab, { username, password }, { submit = true, userSel = 'input[name=username]', passSel = 'input[type=password]', buttonSel = 'button[type=submit]', sendFn = send } = {}) {
  await helperFill(tab, userSel, username, { sendFn })
  await helperFill(tab, passSel, password, { sendFn })
  if (submit === 'enter') {
    // 로그인 칸이 프레임 안에 있으면 단추 선택자가 맨 위 프레임에서 안 보인다: 칸에 초점이 있는 채 Enter 로 제출한다(M7-4)
    const res = await sendFn({ op: 'run', tab, args: ['press', 'Enter'], helper: true })
    if (!res.ok) throw new Error(String(res.error ?? '로그인 Enter 실패').split('\n')[0])
  } else if (submit) {
    const res = await sendFn({ op: 'run', tab, args: ['click', buttonSel], helper: true })
    if (!res.ok) throw new Error(String(res.error ?? '로그인 단추 실패').split('\n')[0])
  }
  return true
}

// "다 했음" 누르기(시험 모드만): 앱이 그 탭의 보이는 비밀번호 칸을 다시 세어 0 이면 사람 차례를 풀고, 남아 있으면 풀지 않는다.
// 답 { released, remaining? }. 시험 모드가 아니면 HelperRefused.
export async function done(tab, { sendFn = send } = {}) {
  const res = await sendFn({ op: 'human-done', tab, helper: true })
  if (res.ok) return res.data
  if (res.code === 'secret_input') throw new HelperRefused(refusal(res))
  throw new Error(String(res.error ?? '시험 도우미 실패').split('\n')[0])
}

// "그대로 넘기기": 비밀번호 칸이 원래 있는 업무 쪽에서 사람이 칸이 보여도 풀기로 고른 것을 대신한다.
export async function passOn(tab, { sendFn = send } = {}) {
  const res = await sendFn({ op: 'human-done', tab, helper: true, passOn: true })
  if (res.ok) return res.data
  if (res.code === 'secret_input') throw new HelperRefused(refusal(res))
  throw new Error(String(res.error ?? '시험 도우미 실패').split('\n')[0])
}

// 기본 인증(M6-4): 사람이 탭 줄 띠의 아이디·비밀번호 칸에 넣고 "넣기"(cancel 이면 "취소")를 누른 것을 대신한다(시험 모드만).
// 칸은 앱 화면(탭 줄)에 있고 글자는 앱 안에서만 오간다. 시험 모드가 아니면 HelperRefused.
export async function basicAuth(tab, { username, password, cancel = false }, { sendFn = send } = {}) {
  if (cancel) return helperFill(tab, '#mab-basic-cancel', '', { sendFn })
  await helperFill(tab, '#mab-basic-user', username, { sendFn })
  await helperFill(tab, '#mab-basic-pass', password, { sendFn })
  return helperFill(tab, '#mab-basic-submit', '', { sendFn })
}
