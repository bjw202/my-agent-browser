// 09 --session: 변수 이어짐, 걸린 시간, 시간 넘김(EGO_DEADLINE). 셸에서 아래처럼 부른다.
//   ego-browser nodejs --session mab-study-dfs -e 'var n = 41; const t0 = Date.now(); "set"'
//   ego-browser nodejs --session mab-study-dfs -e 'n + 1'
//   ego-browser nodejs --session mab-study-dfs --timeout-ms 1000 -e 'await new Promise(r => setTimeout(r, 3000)); "late"'
//   ego-browser nodejs --session mab-study-dfs -e 'typeof n'
