import { test } from 'node:test'
import assert from 'node:assert/strict'
import { act } from 'react'
import { openMinutes, meeting, calendar, record, find, click, fill, openHistory, dialog } from './meetingHarness.mjs'

const projects = [{ year: 2026, project: '공동 사업', research: ['실험 A', '실험 B'], studyIds: ['A', 'B'] }]
const base = { studyId: 'A', research: '실험 A', project: '공동 사업', year: 2026, source: 'link', type: '링크',
  aiSearch: true, aiAudience: 'all', visibility: 'all', ownerId: 'b', name: '사업비 보고서' }
const items = [
  { ...base, id: 'report', fileName: 'budget-1.pdf' },
  { ...base, id: 'more', name: '추가 분석' },
  { ...base, id: 'other', studyId: 'B', research: '실험 B', name: '사업비 B' },
  { ...base, id: 'secret', visibility: 'private', name: '비공개' },
  { ...base, id: 'manual', aiSearch: false, name: '수동 자료' },
]
const talks = [{ presenterId: 'a', materialIds: ['report'] }, { presenterId: 'b', materialIds: ['more'] }]
const event = { ...meeting, talks, studyId: 'A', research: '2026년 · 공동 사업 / 실험 A' }
const live = (t, changes = {}, props = {}) =>
  openMinutes(t, { stage: 'live', event, ...changes }, { projects, items, ...props })
async function ask(question) {
  await fill('.meet-question input', question)
  await click('보내기')
}
const results = () => [...document.querySelectorAll('.meet-refs .meet-value')].map(button => button.textContent)
const control = label => '[aria-label="' + label + '"]'

test('연구를 선택한 뒤 아카이브 목록이 비어도 선택한 연구 범위를 유지한다', async t => {
  const available = [...projects]
  await live(t, {}, { projects: available })
  await click('회의 일정으로')
  await click('회의 만들기')
  await fill('[name=research]', 'B')
  available.length = 0
  await fill('[name=title]', '연구 점검')
  await fill('[name=time]', '16:00')
  await click('일정에 추가')
  assert.equal(calendar().at(-1).studyId, 'B')
  assert.equal(calendar().at(-1).research, '2026년 · 공동 사업 / 실험 B')
})

test('연구가 지정된 세미나를 발표자 및 자료와 함께 만들고 일정 상세에서 확인한다', async t => {
  await live(t)
  await click('회의 일정으로')
  await click('회의 만들기')
  await fill('[name=title]', '자료 검토')
  await fill('[name=time]', '13:00')
  await fill('[name=research]', 'A')
  assert.equal(document.querySelector('.seminar-plan'), null)
  await fill('[name=kind]', '세미나')
  await click('연구원 B')
  await fill(control('발표자 추가'), 'b')
  const select = control('연구원 B 발표 자료 연결')
  assert.deepEqual([...find(select).options].map(o => o.value), ['', 'report', 'more', 'manual'])
  await fill(select, 'manual')
  await click('일정에 추가')
  const saved = calendar().at(-1)
  assert.equal(saved.studyId, 'A')
  assert.equal(saved.research, event.research)
  assert.deepEqual(saved.talks, [{ presenterId: 'b', materialIds: ['manual'] }])
  await click('일정 보기')
  assert.ok(dialog().textContent.includes(event.research))
  await click('일정 변경')
  await click('변경 완료')
  assert.deepEqual(calendar().at(-1).talks, saved.talks)
})

test('GO는 선택 연구의 검색 허용 자료만 보여 주고 전체 보기와 검색 결과를 오가며 기록을 유지한다', async t => {
  const opened = []
  await live(t, {}, { download: async file => opened.push(file.id) })
  await fill('.meet-note-form textarea', '검토한 금액')
  await click('기록 추가')
  await ask('사업비 관련 자료 찾아줘')
  assert.equal(results().length, 1)
  assert.match(results()[0], /사업비 보고서/)
  await click('전체 자료 2')
  assert.equal(results().length, 2)
  await click('검색 결과 1')
  await fill('.meet-refs input', 'BUDGET-1.PDF')
  assert.equal(results().length, 1)
  await act(() => find('.meet-refs .meet-value').click())
  await click('링크 열기')
  assert.deepEqual(opened, ['report'])
  await fill('.meet-refs input', '비공개')
  assert.equal(results().length, 0)
  await click('실시간 회의록')
  assert.match(find('.meet-transcript').textContent, /검토한 금액/)
})

test('유효하지 않은 GO 날짜는 기존 초안을 덮어쓰지 않고 오류를 알린다', async t => {
  await live(t)
  await ask('다음 회의 2월 30일 15시')
  assert.equal(record().draft, undefined)
  assert.ok(find('.meet-chat [role=alert]'))
  await ask('다음 회의 1월 5일 오후 2시 30분')
  const draft = record().draft
  assert.equal(draft.studyId, 'A')
  assert.equal(draft.time, '14:30')
  await ask('다음 회의 1월 6일 24:90')
  assert.deepEqual(record().draft, draft)
  await click('회의 종료')
  await click('종료하고 점검하기')
  await click('일정 확인 · 예약')
  assert.equal(find('select[name=research]').value, 'A')
  await click('일정에 추가')
  assert.equal(calendar().at(-1).studyId, 'A')
})

test('발표 전환과 진행 중 순서 변경 후에도 현재 발표자, 자료와 입력하던 발언이 유지된다', async t => {
  const opened = []
  await live(t, {}, { download: async file => opened.push(file.id) })
  await fill('.meet-note-form textarea', '발언 초안')
  await click('발표 모드')
  await click('타이머 시작')
  assert.equal(typeof record().presentation.startedAt, 'number')
  await click('다음 발표')
  assert.equal(record().presentation.presenterId, 'b')
  await click('링크 열기')
  assert.deepEqual(opened, ['more'])
  await click('발표 순서 편집')
  await act(() => find(control('연구원 B 위로 이동')).click())
  await click('순서 저장')
  assert.deepEqual(record().event.talks, [talks[1], talks[0]])
  assert.equal(record().presentation.presenterId, 'b')
  await click('회의로 돌아가기')
  assert.equal(find('.meet-note-form textarea').value, '발언 초안')
  await click('회의 일정으로')
  await openHistory()
  await click('발표 모드')
  assert.equal(record().presentation.presenterId, 'b')
})

test('일반 미팅에는 발표 모드가 없으며 연구를 선택하지 않아도 생성할 수 있다', async t => {
  await live(t, { event: { ...meeting, kind: '미팅' } })
  assert.doesNotMatch(document.body.textContent, /발표 모드/)
  await click('회의 일정으로')
  await click('회의 만들기')
  await fill('[name=title]', '일반 회의')
  await fill('[name=time]', '13:00')
  await click('일정에 추가')
  assert.equal(calendar().at(-1).studyId, undefined)
  assert.equal(calendar().at(-1).talks, undefined)
})

test('날짜·시간만 입력해도 GO가 잘못된 값을 안내하고 유효한 입력으로 고칠 수 있다', async t => {
  await live(t)
  await ask('2월 30일 오후 2시')
  assert.equal(record().draft, undefined)
  assert.ok(find('.meet-chat [role=alert]'))
  await ask('2028년 2월 29일 오후 3시')
  assert.equal(record().draft.day, '2028-02-29')
  await act(() => find('.meet-assistant > .meet-actions button:nth-child(2)').click())
  assert.equal(record().draft.day, '2028-02-29')
})

test('저장한 발표 순서가 없는 기존 세미나에서도 발표자를 지정하고 회의 종료 시 타이머를 멈춘다', async t => {
  await live(t, { event: meeting })
  await click('발표 모드')
  await click('발표 순서 편집')
  await fill(control('발표자 추가'), 'b')
  await click('순서 저장')
  await click('타이머 시작')
  await click('회의 종료')
  await click('종료하고 점검하기')
  assert.equal(record().stage, 'review')
  assert.equal(record().presentation.presenterId, 'b')
  assert.equal(record().presentation.startedAt, undefined)
})

test('선택한 연구와 다른 자료 및 현재 계정에 비공개인 자료는 발표 화면에 표시하지 않는다', async t => {
  const restricted = [{ presenterId:'b', materialIds:['other','secret'] }]
  await live(t, { event: { ...event, talks: restricted } })
  await click('발표 모드')
  assert.equal(document.querySelector('.preview-panel'), null)
  assert.doesNotMatch(find('.seminar-stage').textContent, /사업비 B|비공개/)
})
