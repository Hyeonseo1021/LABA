import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openMinutes, meeting, record, find, click, fill, openHistory, dialog, failNextWrite } from './meetingHarness.mjs'

const first = { title: '보고서 작성', assignee: '연구원 A', assigneeId: 'a', due: '2027-01-10', done: false }
const second = { ...first, assignee: '연구원 B', assigneeId: 'b' }
const third = { title: '장비 확인', assignee: '', due: '', done: true }
const owner = '[aria-label="담당자별 업무"]'
const status = '[aria-label="업무 상태"]'
const rows = () => [...document.querySelectorAll('.meeting-task-row')]

test('진행 중 이전 회의록을 읽어도 현재 입력 중인 발언을 유지한다', async t => {
  const previous = { id: 'prior', event: { ...meeting, id: 'prior', title: '지난 회의', day: '2026-12-20' },
    started: 1, stage: 'saved', notes: [], decision: '시제품 검토', task: third }
  await openMinutes(t, { stage: 'live', event: { ...meeting, followUpFor: previous.id } }, {}, [previous])
  await fill('.meet-note-form textarea', '추가 질문')
  await click('이전 회의록')
  assert.match(dialog().textContent, /지난 회의/)
  assert.match(dialog().textContent, /시제품 검토/)
  assert.match(dialog().textContent, /장비 확인/)
  assert.equal(dialog().querySelector('input,textarea,select'), null)
  await click('닫기', dialog().querySelector('footer'))
  assert.equal(find('.meet-note-form textarea').value, '추가 질문')
})

test('기존 단일 업무를 읽어도 저장하지 않고 새 업무를 추가하면 배열로 함께 보존한다', async t => {
  const task = { title: '연구비 검토', assignee: '연구원 A', due: '', done: false }
  await openMinutes(t, { task })
  assert.deepEqual(record().task, task)
  assert.equal(record().tasks, undefined)
  await click('후속 업무 추가')
  await fill('dialog input[name=title]', second.title)
  await fill('dialog select[name=assignee]', 'b')
  await fill('dialog input[name=due]', second.due)
  await click('변경 저장')
  await click('회의 일정으로')
  await openHistory()
  assert.equal(record().task, undefined)
  assert.deepEqual(record().tasks, [task, second])
  assert.equal(rows().length, 2)
})

test('담당자와 상태로 필터한 뒤 같은 제목의 업무 중 선택한 행만 완료한다', async t => {
  await openMinutes(t, { tasks: [first, second, third] })
  assert.match(find('.meeting-tasks > header').textContent, /1 \/ 3 완료/)
  await fill(owner, 'b')
  assert.match(find('.meeting-tasks > header').textContent, /0 \/ 1 완료/)
  await fill(status, 'open')
  assert.equal(rows().length, 1)
  await click('완료로 표시', rows()[0])
  assert.deepEqual(record().tasks, [first, { ...second, done: true }, third])
  assert.equal(rows().length, 0)
  await fill(status, 'done')
  assert.equal(rows().length, 1)
  assert.match(find('.meeting-tasks > header').textContent, /1 \/ 1 완료/)
  await fill(owner, 'unassigned')
  assert.match(rows()[0].textContent, /장비 확인/)
})

test('필터한 업무를 편집하면 올바른 담당자와 완료 상태가 유지된다', async t => {
  await openMinutes(t, { tasks: [first, second, third] })
  await fill(owner, 'unassigned')
  await click('담당 · 기한 수정')
  await fill('dialog input[name=title]', '장비 정비')
  await fill('dialog select[name=assignee]', 'a')
  await click('변경 저장')
  assert.deepEqual(record().tasks, [first, second, { ...third, title: '장비 정비', assignee: '연구원 A', assigneeId: 'a' }])
  assert.ok(rows().some(row => row.textContent.includes('장비 정비')))
})

test('삭제를 취소할 수 있고 확인하면 선택한 업무만 제거한다', async t => {
  await openMinutes(t, { tasks: [first, second, third] })
  await click('삭제', rows()[1])
  await click('취소', dialog())
  assert.deepEqual(record().tasks, [first, second, third])
  await click('삭제', rows()[1])
  await click('업무 삭제', dialog())
  assert.deepEqual(record().tasks, [first, third])
})

test('예전 형식의 마지막 업무를 삭제한 뒤 다시 열어도 빈 목록을 유지한다', async t => {
  await openMinutes(t, { task: first })
  await click('삭제', rows()[0])
  await click('업무 삭제', dialog())
  await click('회의 일정으로')
  await openHistory()
  assert.equal(record().task, undefined)
  assert.deepEqual(record().tasks, [])
  assert.equal(rows().length, 0)
  assert.match(find('.meeting-tasks').textContent, /등록된 후속 업무가 없어요/)
})

test('특정 담당자의 마지막 업무를 삭제하면 그 담당자의 필터가 다시 적용되지 않는다', async t => {
  await openMinutes(t, { tasks: [first, second] })
  await fill(owner, 'b')
  await click('삭제', rows()[0])
  await click('업무 삭제', dialog())
  assert.equal(find(owner).value, 'all')
  await click('후속 업무 추가')
  await fill('dialog input[name=title]', '후속 실험')
  await fill('dialog select[name=assignee]', 'b')
  await click('변경 저장')
  assert.equal(find(owner).value, 'all')
  assert.equal(rows().length, 2)
})

test('같은 이름의 구성원과 구분되지 않는 예전 담당자를 자동으로 바꾸지 않는다', async t => {
  const original = { title: '자료 작성', assignee: '동명이인', due: '', done: true }
  const lab = { id: 'lab', members: [{userId:'a',name:'동명이인'}, {userId:'b',name:'동명이인'}] }
  await openMinutes(t, { task: original }, { lab })
  await click('담당 · 기한 수정')
  await fill('dialog input[name=due]', first.due)
  await click('변경 저장')
  assert.deepEqual(record().tasks, [{ ...original, due: first.due }])
  await click('담당 · 기한 수정')
  await fill('dialog select[name=assignee]', 'b')
  await click('변경 저장')
  assert.equal(record().tasks[0].assigneeId, 'b')
  assert.equal(record().tasks[0].assignee, '동명이인')
})

test('실시간 회의에서 GO와 후속 업무 탭이 같은 목록을 공유하고 입력하던 발언을 보존한다', async t => {
  await openMinutes(t, { stage: 'live', tasks: [first] })
  await fill('.meet-note-form textarea', '저장 전 발언')
  await fill('.meet-question input', '이번 회의의 할 일을 정리해줘')
  await click('보내기')
  await click('후속 업무 추가')
  await fill('dialog input[name=title]', '리뷰')
  await click('변경 저장')
  await click('실시간 회의록')
  assert.equal(find('.meet-note-form textarea').value, '저장 전 발언')
  await click('후속 업무')
  assert.equal(rows().length, 2)
  assert.deepEqual(record().tasks, [first, { title: '리뷰', assignee: '', due: '', done: false }])
})

test('저장 실패 시 입력값이 유지되고 재시도해도 업무가 중복되지 않는다', async t => {
  await openMinutes(t, { tasks: [first] })
  await click('후속 업무 추가')
  await fill('dialog input[name=title]', '추가 분석')
  failNextWrite(t)
  await click('변경 저장')
  assert.deepEqual(record().tasks, [first])
  const alert = find('.meet-page > dialog[open]')
  assert.match(alert.textContent, /회의록을 저장하지 못했습니다/)
  await click('닫기', alert.querySelector('footer'))
  assert.equal(find('dialog input[name=title]').value, '추가 분석')
  await click('변경 저장')
  assert.equal(record().tasks.length, 2)
})
