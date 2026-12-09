// M10-2: 새 과제 T14·T15·T16·T22 의 판정 함수·긴 목록 쪽·compare 가 새 과제를 아는지. 공개 사이트를 부르지 않는다.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { TASKS, bookRowsFromHtml, bookRowsFromSnapshot, checkBook, editRefOfRow, firstAfterDueSort, hasMoreHint, longListValue, refOf, snapshotTable, tablesFromHtml } from '../scripts/tasks.mjs'
import { startSim } from '../scripts/intranet-sim/server.mjs'

// 에이전트가 읽는 스냅숏 꼴(손으로 쓴 작은 본보기)
const BOOK_SNAP = `- generic
  - table
    - row
      - rowheader "UPC" [ref=e275]
      - cell "feb7cc7701ecf901" [ref=e276]
    - row
      - rowheader "Price (excl. tax)" [ref=e279]
      - cell "£23.88" [ref=e280]
    - row
      - rowheader "Availability" [ref=e285]
      - cell "In stock (19 available)" [ref=e286]`
const BOOK_HTML = '<tr><th>UPC</th><td>feb7cc7701ecf901</td></tr><tr><th>Price (excl. tax)</th><td>£23.88</td></tr><tr>\n<th>Availability</th>\n<td>In stock (19 available)</td></tr>'

test('T14 판정: 상세 표를 스냅숏과 따로 읽은 html 에서 같은 값으로 읽고, 한 칸이라도 다르면 까닭을 돌려준다', () => {
  const got = bookRowsFromSnapshot(BOOK_SNAP)
  const truth = bookRowsFromHtml(BOOK_HTML)
  assert.equal(got.UPC, 'feb7cc7701ecf901')
  assert.equal(checkBook(got, truth), null)
  assert.match(checkBook({ ...got, UPC: 'x' }, truth), /UPC/)
  assert.match(checkBook({ ...got, Availability: 'In stock (3 available)' }, truth), /Availability/)
  assert.match(checkBook(got, {}), /없음/) // 따로 읽은 값이 비면 통과로 치지 않음
})

test('refOf: 역할·이름이 같은 줄의 ref, after 로 범위를 좁힘, 없으면 null', () => {
  const s = '- link "Olio" [ref=e216] hint="x"\n- heading "Olio" [level=3, ref=e194]\n  - link "Olio" [ref=e217]'
  assert.equal(refOf(s, 'link', 'Olio'), 'e216')
  assert.equal(refOf(s, 'link', 'Olio', { after: 'heading "Olio"' }), 'e217')
  assert.equal(refOf(s, 'link', 'Nope'), null)
})

const TABLES_SNAP = `- table
  - row
    - columnheader "Last Name" [ref=e57]
    - columnheader "Due" [ref=e60]
  - row
    - cell "Conway" [ref=e25]
    - cell "$99.00" [ref=e26]
- table
  - row
    - columnheader "Last Name" [ref=e71]
    - columnheader "First Name" [ref=e72]
    - columnheader "Email" [ref=e73]
    - columnheader "Due" [ref=e74]
  - row
    - cell "Smith" [ref=e90]
    - cell "John" [ref=e91]
    - cell "jsmith@gmail.com" [ref=e92]
    - cell "$50.00" [ref=e93]
  - row
    - cell "Conway" [ref=e49]
    - cell "Tim" [ref=e50]
    - cell "tconway@earthlink.net" [ref=e51]
    - cell "$50.00" [ref=e52]`

test('T15 판정: 표 2 만 읽고(표 1 의 Conway 와 섞이지 않음) 정렬 뒤 첫 줄은 가장 작은 Due 의 성 가운데 하나', () => {
  const t2 = snapshotTable(TABLES_SNAP, 1)
  assert.deepEqual(t2.header, ['Last Name', 'First Name', 'Email', 'Due'])
  assert.equal(t2.rows.find((r) => r[0] === 'Conway')[3], '$50.00')
  assert.equal(snapshotTable(TABLES_SNAP, 0).rows[0][1], '$99.00')
  assert.equal(snapshotTable(TABLES_SNAP, 2), null)
  const html = `<table id="table1"><tbody><tr><td>X</td></tr></tbody></table><table id="table2"><tbody>
    <tr><td class="last-name">Smith</td><td>John</td><td>a@b</td><td class="dues">$50.00</td><td>w</td></tr>
    <tr><td class="last-name">Bach</td><td>Frank</td><td>b@c</td><td class="dues">$51.00</td><td>w</td></tr>
    <tr><td class="last-name">Doe</td><td>Jason</td><td>c@d</td><td class="dues">$100.00</td><td>w</td></tr>
    <tr><td class="last-name">Conway</td><td>Tim</td><td>d@e</td><td class="dues">$50.00</td><td>w</td></tr></tbody></table>`
  const rows = tablesFromHtml(html, 1)
  assert.equal(rows.length, 4)
  assert.equal(rows.find((r) => r.last === 'Conway').due, '$50.00')
  assert.deepEqual(firstAfterDueSort(rows), ['Smith', 'Conway'])
  assert.ok(!firstAfterDueSort(rows).includes('Doe'))
})

test('T16 판정: Iuvaret4 줄의 edit 링크 ref 를 고르고(다른 줄·delete 가 아님), 줄이 없으면 null', () => {
  const s = `- cell "Iuvaret3" [ref=e30]
- link "edit" [ref=e93]
- cell "Iuvaret4" [ref=e38]
- link "edit" [ref=e95] hint="in:Iuvaret4"
- link "delete" [ref=e96]
- cell "Iuvaret5" [ref=e45]
- link "edit" [ref=e97]`
  assert.equal(editRefOfRow(s, 'Iuvaret4'), 'e95')
  assert.equal(editRefOfRow(s, 'Iuvaret9'), null)
})

test('T22 쪽: 흉내 사이트 /m10/list?n=200 은 200행, 180번째 행 값은 손계산(180×7919 mod 9973=9254, 180 mod 26=24→Y)과 같다', async () => {
  const sim = await startSim()
  try {
    const html = await (await fetch(`${sim.app}/m10/list?n=200`)).text()
    const rows = [...html.matchAll(/<tr><td>(\d+)<\/td><td>(항목 \d+)<\/td><td>([^<]*)<\/td><\/tr>/g)]
    assert.equal(rows.length, 200)
    assert.equal(new Set(rows.map((r) => r[3])).size, 200) // 값이 겹치지 않아 번호를 잘못 읽으면 드러남
    assert.equal(rows[179][2], '항목 180')
    assert.equal(rows[179][3], 'V9254-Y')
    assert.equal(html.includes('V9254-Y'), true)
    assert.equal(html.split('V9254-Y').length - 1, 1)
    assert.equal(((await (await fetch(`${sim.app}/m10/list`)).text()).match(/<td>항목 /g) ?? []).length, 200) // n 을 안 주면 200
  } finally {
    await sim.close()
  }
})

test('T22 판정 함수: 스냅숏 표에서 항목 180 의 값을 읽고, 없으면 null, 안내 줄이 있어야 hasMoreHint', () => {
  const snap = `- table
  - row
    - cell "179" [ref=e1]
    - cell "항목 179" [ref=e2]
    - cell "V1-A" [ref=e3]
  - row
    - cell "180" [ref=e4]
    - cell "항목 180" [ref=e5]
    - cell "V9254-Y" [ref=e6]`
  assert.equal(longListValue(snap, 180), 'V9254-Y')
  assert.equal(longListValue(snap, 18), null)
  assert.equal(hasMoreHint(snap), false)
  assert.equal(hasMoreHint(`${snap}\n[아래에 더 있음: 지금 위치 0, 화면 높이 800, 쪽 높이 6000 — 쪽 전체는 snapshot --full]`), true)
})

test('새 과제 이름을 과제 목록이 알고, 기존 T1~T21 은 그대로 있다', () => {
  for (const n of ['T14', 'T15', 'T16', 'T22']) assert.equal(typeof TASKS[n], 'function', n)
  for (const n of ['T1', 'T11', 'T17', 'T12a', 'T13s', 'T19', 'T20', 'T21s']) assert.equal(typeof TASKS[n], 'function', n)
})

test('compare 가 T14~T16 을 안다: 과제 목록·판정(CHECK)·mab/ego 과제 파일 쌍, T16 은 버튼 id 로 누르지 않는다', () => {
  const src = fs.readFileSync(new URL('../scripts/compare.mjs', import.meta.url), 'utf8')
  assert.match(src, /const TASKS = \[[^\]]*'T14', 'T15', 'T16'/)
  for (const n of ['T14', 'T15', 'T16']) {
    assert.match(src, new RegExp(`^  ${n}: `, 'm'), `CHECK ${n}`)
    for (const tool of ['mab', 'ego']) assert.ok(fs.existsSync(new URL(`../scripts/compare/${tool}/${n}.js`, import.meta.url)), `${tool}/${n}.js`)
  }
  for (const tool of ['mab', 'ego']) {
    const t16 = fs.readFileSync(new URL(`../scripts/compare/${tool}/T16.js`, import.meta.url), 'utf8')
    assert.doesNotMatch(t16, /click\(["'`]#/, `${tool} T16 은 id 선택자로 누르면 안 됨`)
    assert.doesNotMatch(t16, /evaluate\(|\.eval\(/, `${tool} T16 은 eval 지름길을 쓰면 안 됨`)
  }
})
