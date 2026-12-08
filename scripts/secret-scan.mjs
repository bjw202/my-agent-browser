// 비밀 훑기(M7-11): 시험용 가짜 비밀 글자가 레일 기록(.rail/ 의 log.jsonl·review·check·rehearsal)에 남았는지 파일별 출현 수로 센다.
// 사용: node scripts/secret-scan.mjs [--dir 폴더|파일 ...] [--secret 글자 ...] [--stdin]
//   비밀 글자: 흉내 계정 비밀번호(scripts/intranet-sim/accounts.json)는 늘 들어간다. 시험 쿠키·토큰 값은 --secret 인자나 --stdin(한 줄에 하나)으로 더한다.
//   --dir 을 안 쓰면 .rail/ 의 log.jsonl, review, check, rehearsal.
// 출력: 파일 경로와 출현 수만. 비밀 글자는 출력하지 않는다. 한 건이라도 있으면 종료 코드 1.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const DEFAULT_TARGETS = ['log.jsonl', 'review', 'check', 'rehearsal']

export function simSecrets() {
  const j = JSON.parse(fs.readFileSync(path.join(HERE, 'intranet-sim', 'accounts.json'), 'utf8'))
  return j.accounts.map((a) => a.password).filter((x) => typeof x === 'string' && x)
}

function* walk(p) {
  let st
  try { st = fs.lstatSync(p) } catch { return }
  if (st.isSymbolicLink()) return
  if (st.isFile()) return yield p
  if (st.isDirectory()) for (const n of fs.readdirSync(p).sort()) yield* walk(path.join(p, n))
}

const countIn = (buf, needle) => {
  let n = 0
  for (let i = buf.indexOf(needle); i >= 0; i = buf.indexOf(needle, i + needle.length)) n++
  return n
}

// 순수에 가깝게: 폴더들과 비밀 목록을 받아 [{file, count}] (0 인 파일은 뺀다)와 훑은 파일 수를 돌려준다
export function scan(targets, secrets) {
  const needles = [...new Set(secrets.filter((s) => typeof s === 'string' && s))].map((s) => Buffer.from(s))
  const hits = []
  let files = 0
  for (const t of targets) {
    for (const f of walk(t)) {
      files++
      const buf = fs.readFileSync(f)
      const count = needles.reduce((a, nd) => a + countIn(buf, nd), 0)
      if (count > 0) hits.push({ file: f, count })
    }
  }
  return { files, hits, total: hits.reduce((a, h) => a + h.count, 0) }
}

async function main() {
  const a = process.argv.slice(2)
  const dirs = []
  const secrets = simSecrets()
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--dir') dirs.push(a[++i])
    else if (a[i] === '--secret') secrets.push(a[++i])
    else if (a[i] === '--stdin') {
      let text = ''
      for await (const c of process.stdin) text += c
      secrets.push(...text.split(/\r?\n/).filter(Boolean))
    }
  }
  const targets = dirs.length ? dirs : DEFAULT_TARGETS.map((n) => path.join(HERE, '..', '.rail', n))
  const r = scan(targets, secrets)
  for (const h of r.hits) console.log(`${path.relative(process.cwd(), h.file)}: ${h.count}`)
  console.log(`훑은 파일 ${r.files}개, 비밀 글자가 든 파일 ${r.hits.length}개, 출현 ${r.total}회`)
  process.exitCode = r.total > 0 ? 1 : 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
