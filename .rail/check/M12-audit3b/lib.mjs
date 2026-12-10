// M12 감사3b 시험 공용(시험 아님). 감사5 must 3 로 띄우기·신호·소켓 도우미(killOwn 등)와 그것을 쓰던 물러난 재현 a~e 를 지웠다(2026-12-10, 주인 손).
// 남은 재현 f-reclaim-idle-off 가 쓰는 경로 두 개만 내보낸다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const root = path.resolve(import.meta.dirname, '../../..')
export const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a3b-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {} })
