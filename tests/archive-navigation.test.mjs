import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterItems, linkedProjects, linkMeetings, noFilters, recentHistory } from '../src/archiveNavigation.ts'

const studies = [
  { id: 'a', projectId: 'p', year: 2026, project: '사업', research: '연구' },
  { id: 'b', projectId: 'q', year: 2026, project: '사업 2', research: '연구' },
]
const earlier = {
  id: '1',
  studyId: 'a',
  name: '분석',
  type: 'PDF',
  category: '기타',
  createdAt: '2026-11-04',
  updatedAt: '2026-11-06',
  year: 2026,
}
const later = {
  ...earlier,
  id: '2',
  studyId: 'b',
  name: '결과',
  createdAt: '2026-11-05',
  updatedAt: '2026-11-05',
  aiSearch: true,
}
const rows = [
  earlier,
  later,
  { ...earlier, id: '3', deletedAt: '2026-12-01' },
  { ...later, id: '4', deletedAt: '2026-12-02' },
]
const find = (scope, query = '', filters = noFilters, history = []) =>
  filterItems(rows, scope, studies, query, filters, false, history).map((i) => i.id)

test('같은 연구명도 사업과 연구 ID로 구분하고 이름을 바꿔도 일정이 따라간다', () => {
  const projects = linkedProjects(
    studies.map((s) => ({ ...s, research: [s.research] })),
    studies
  )
  assert.deepEqual(
    projects.map((p) => p.studyIds),
    [['a'], ['b']]
  )
  const events = linkMeetings([{ research: '2026년 · 사업 2 / 연구' }], studies)
  assert.equal(events[0].studyId, 'b')
  const next = linkMeetings(events, [{ ...studies[1], research: '새 이름' }])
  assert.equal(next[0].research, '2026년 · 사업 2 / 새 이름')
  assert.equal(linkMeetings(next, studies.slice(0, 1)), next)
  assert.deepEqual(find('project:p'), ['1'])
  assert.deepEqual(find('study:b'), ['2'])
})

test('댓글 수정일에 관계없이 등록일·삭제일 순으로 정렬하고 필터를 조합한다', () => {
  assert.deepEqual(find('all'), ['2', '1'])
  assert.deepEqual(find('trash'), ['4', '3'])
  assert.deepEqual(find('year:2026', '결', { ...noFilters, ai: 'yes', type: 'PDF' }), ['2'])
  assert.deepEqual(find('recent', '분석'), ['1'])
  assert.deepEqual(find('recent'), [])
})

test('최근 열람 목록은 계정별로 구분하고 삭제되거나 권한이 없는 자료를 제외한다', () => {
  const store = new Map()
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  for (const id of ['1', '2', '3', 'missing', '1']) recentHistory('lab.a', id)
  assert.deepEqual(recentHistory('lab.b'), [])
  const history = recentHistory('lab.a')
  assert.deepEqual(
    history.map((r) => r.id),
    ['1', 'missing', '3', '2']
  )
  assert.deepEqual(find('recent', '', noFilters, history), ['1', '2'])
})
