import test from 'node:test'
import assert from 'node:assert/strict'
import { buildHistory, filterHistory, initialHistoryFilters } from '../src/historyFilters.ts'

const projects = [
  { year: 2026, project: '사업 1', research: ['실험'], studyIds: ['a'] },
  { year: 2026, project: '사업 2', research: ['실험'], studyIds: ['b'] },
]
const firstLabel = '2026년 · 사업 1 / 실험'
const original = {
  id: 'r1', started: 10, stage: 'saved', decision: '비교군 추가', notes: [{ author: '서연', body: '시약 보관 점검' }],
  event: { title: 'QC 회의', day: '2026-03-05', time: '10:00', studyId: 'a', research: '이전 이름', memo: '분석 지침' },
  task: { title: '기존 보고서 검토', assignee: '서준' },
}
const followUp = {
  ...original, id: 'r2', started: 9, stage: 'review', decision: '', notes: [], task: undefined,
  tasks: [{ title: '기록 정리', assignee: '지민' }, { title: '장비 예약', assignee: '주원' }],
  event: { title: '세미나', day: '2026-04-02', time: '14:00', studyId: 'b', research: '2026년 · 사업 2 / 실험' },
}
const legacy = { ...original, id: 'r3', event: { ...original.event, day: '2026-02-28', studyId: undefined, research: firstLabel } }
const unlinked = { ...followUp, id: 'r4', stage: 'live', event: { title: '공지', day: '2026-04-14', time: '18:00' } }
const records = [original, followUp, legacy, unlinked]
const history = buildHistory(records, projects)
const result = (input, data = history) => filterHistory(data.entries, { ...initialHistoryFilters, ...input }).map(row => row.record.id)

test('동일한 이름의 다른 연구는 ID로 분리하고 이전 이름과 기존 표기는 올바른 연구에 모은다', () => {
  const group = history.studies.find(study => study.label === firstLabel)
  assert.equal(group.count, 2)
  assert.deepEqual(result({ study: group.key }), ['r1', 'r3'])
  assert.equal(history.studies.length, 3)
})

test('연구를 선택하지 않은 회의록도 따로 모아 볼 수 있다', () => {
  const group = history.studies.find(study => study.label === '연구 미지정')
  assert.deepEqual(result({ study: group.key }), ['r4'])
})

test('연구 ID가 다른 기록들은 아카이브를 불러오지 못해도 같은 그룹으로 합치지 않는다', () => {
  const sameName = { ...followUp, event: { ...followUp.event, research: firstLabel } }
  const oldA = { ...original, event: { ...original.event, research: firstLabel } }
  const data = buildHistory([sameName, oldA, legacy], [])
  assert.equal(data.studies.length, 3)
  for (const group of data.studies) assert.equal(result({ study: group.key }, data).length, 1)
})

test('검색 조건이 없으면 일정 날짜와 시간의 내림차순으로 반환하고 원본 순서를 유지한다', () => {
  assert.deepEqual(result({}), ['r4', 'r2', 'r1', 'r3'])
  assert.deepEqual(records.map(row => row.id), ['r1', 'r2', 'r3', 'r4'])
})

test('같은 날짜의 기록은 회의 시각을 기준으로 정렬한다', () => {
  const afternoon = { ...original, id: 'pm', event: { ...original.event, time: '16:00' } }
  assert.deepEqual(result({}, buildHistory([original, afternoon], [])), ['pm', 'r1'])
})

test('검색어의 대소문자와 공백을 정리하고 제목, 결정, 발언, 메모, 담당자를 함께 검색한다', () => {
  assert.deepEqual(result({ query: '  qc   비교군 시약   지침 서준 ' }), ['r1', 'r3'])
  assert.deepEqual(result({ query: '세미나 주원 예약' }), ['r2'])
  assert.deepEqual(result({ query: '이전 이름' }), ['r1'])
})

test('시작일과 종료일을 포함하며 회의 단계와 조합할 수 있다', () => {
  assert.deepEqual(result({ from: '2026-03-05', to: '2026-04-02' }), ['r2', 'r1'])
  assert.deepEqual(result({ stage: 'review', from: '2026-04-02' }), ['r2'])
  assert.deepEqual(result({ from: '2026-04-14', to: '2026-04-02' }), [])
  assert.deepEqual(result({ stage: 'saved', to: '2026-02-28' }), ['r3'])
})

test('날짜 검색은 숫자 표기와 한글 표기를 지원한다', () => {
  for (const query of ['2026-03-05', '2026.3.5', '2026/03/05', '2026년 3월 5일', '3월 5일']) {
    assert.deepEqual(result({ query }), ['r1'], query)
  }
  assert.deepEqual(result({ query: '2026-04' }), ['r4', 'r2'])
})

test('날짜의 일부분이 같은 다른 날은 포함하지 않는다', () => {
  const later = { ...original, id: 'later', event: { ...original.event, day: '2026-03-15' } }
  const data = buildHistory([original, later], projects)
  for (const query of ['5일', '3월 5일', '2026년3월5일', '2026. 03. 05.', '2026-03-05 QC']) {
    assert.deepEqual(result({ query }, data), ['r1'], query)
  }
})

test('회의 날짜와 다른 결정 사항의 날짜는 원문과 복합 검색어로 찾을 수 있다', () => {
  const february = { ...legacy, decision: '3월 5일 제출' }
  const data = buildHistory([february], projects)
  for (const query of ['3월 5일', '3월 5일 제출', '3월5일 제출']) {
    assert.deepEqual(result({ query }, data), ['r3'], query)
  }
  assert.deepEqual(result({ from: '2026-03-01', query: '3월 5일 제출' }, data), [])
})

test('발언 속 날짜가 일치하는 발췌문만 찾고 다른 날짜의 일부와 혼동하지 않는다', () => {
  const notes = [{ author: '지오', body: '2월 1일 제출' }]
  const data = buildHistory([{ ...followUp, notes }, { ...legacy, decision: '2월 11일 제출' }], projects)
  const matches = filterHistory(data.entries, { ...initialHistoryFilters, query: '2월 1일' })
  assert.deepEqual(matches.map(row => row.record.id), ['r2'])
  assert.match(matches[0].excerpt, /2월 1일 제출/)
})

test('구성원 이름으로 찾은 발언과 후속 업무는 검색 결과에 해당 내용을 표시한다', () => {
  const excerpt = query => filterHistory(history.entries, { ...initialHistoryFilters, query })[0].excerpt
  assert.match(excerpt('서연'), /시약 보관 점검/)
  assert.match(excerpt('주원'), /장비 예약/)
})

test('검색한 단어가 긴 발언 끝에 있어도 결과에 노출된다', () => {
  const notes = [{ author: '연구원 A', body: '회의 '.repeat(600) + '특이사항' }]
  const data = buildHistory([{ ...original, notes }], projects)
  const [match] = filterHistory(data.entries, { ...initialHistoryFilters, query: '특이사항' })
  assert.match(match.excerpt, /특이사항/)
  assert.ok(match.excerpt.length < 200)
})
