import test from 'node:test'
import assert from 'node:assert/strict'
import * as records from '../src/meetingRecords.ts'
import { asDate, minutesKey, names, newDraft, references, scheduledDays, startRecord, when } from '../src/meetingRecords.ts'

const meeting = { id: 'weekly', day: '2026-11-04', time: '10:00', kind: '세미나', title: '연구 검토', ownerId: 'u', guests: ['v'], repeat: 'weekly', place: '' }
const november = asDate(meeting.day)

test('기존 업무는 읽기만 해도 유지되고 빈 업무 목록은 삭제된 단일 업무를 복원하지 않는다', () => {
  const task = { title: '정산', assignee: '김', done: false, due: '' }
  const old = { task }
  assert.deepEqual(records.meetingTasks(old), [task])
  assert.deepEqual(old, { task })
  assert.deepEqual(records.meetingTasks({ task, tasks: [] }), [])
  assert.deepEqual(records.meetingTasks({}), [])
})

test('후속 회의는 원본 회차로만 연결하며 일정 삭제 뒤에도 회의록 간 이동이 가능하다', () => {
  const first = startRecord(meeting)
  const second = startRecord({ ...meeting, day:'2026-11-11' })
  const followup = startRecord({ ...newDraft(first, 'u'), id: 'child' })
  const all = [second, first, followup]
  assert.equal(records.relatedMeetings(first, all).next, followup)
  assert.equal(records.relatedMeetings(second, all).next, undefined)
  assert.equal(records.relatedMeetings(followup, all).previous, first)
  assert.equal(records.relatedMeetings(followup, [followup]).previous, undefined)
})

test('기존 연구를 다음 회의로 넘기되 이전 발표자와 자료를 자동으로 재사용하지 않는다', () => {
  const record = startRecord({ ...meeting, studyId: 'a', research: '2026년 · 사업 / 실험', talks: [{ presenterId: 'v', materialIds: ['file'] }] })
  const draft = newDraft(record, 'v')
  assert.equal(draft.studyId, 'a')
  assert.equal(draft.research, record.event.research)
  assert.equal(draft.talks, undefined)
})

test('예약한 회의의 후속 일정만 중복으로 판정하고 같은 시간의 다른 회의는 허용한다', () => {
  const first = newDraft(startRecord(meeting), 'v')
  const saved = [{ ...first, id: 'booking' }]
  assert.equal(records.isDuplicateFollowUp(saved, { ...first, time: '12:00' }), true)
  assert.equal(records.isDuplicateFollowUp(saved, { ...first, followUpFor: 'other' }), false)
  assert.equal(records.isDuplicateFollowUp([meeting], { ...first, followUpFor: undefined }), false)
})

test('연구 ID와 열람 권한을 먼저 적용하고 GO 검색 동의는 별도로 적용한다', () => {
  const base = { name: '공통 제목', fileName: 'Budget.pdf', ownerId: 'v', studyId: 'one',
    year: 2026, project: '사업', research: '연구', visibility: 'participants', participantIds: ['u'], aiSearch: true, aiAudience: 'participants' }
  const manual = { ...base, aiSearch: false }
  const files = [base, manual, { ...base, studyId: 'two' }, { ...base, deletedAt: 'x' },
    { ...base, visibility:'private' }, { ...base, participantIds: [] }]
  const visible = records.meetingMaterials(files, 'u', { studyId:'one' })
  assert.deepEqual(visible, [base, manual])
  assert.deepEqual(records.filterMaterials(references(visible, 'u', ''), 'budget'), [base])
  assert.deepEqual(records.meetingMaterials(files, 'u', { studyId: 'gone' }), [])
  assert.deepEqual(records.meetingMaterials([base], 'u', { research: '2026년 · 사업 / 연구' }), [base])
  assert.deepEqual(records.meetingMaterials([base], 'u', {}), [base])
})

test('each occurrence has independent minutes and personal events stay off the meeting calendar', () => {
  const days = scheduledDays(november, [meeting, { ...meeting, id: 'p', kind: '개인' }], [startRecord(meeting)])
  const remaining = days.flatMap(cell => cell?.events ?? [])
  assert.deepEqual(remaining.map(m => m.day), ['2026-11-11', '2026-11-18', '2026-11-25'])
  assert.equal(when(remaining[0]), '11월 11일 (수) 10:00')
  assert.equal(meeting.day, '2026-11-04')
  assert.notEqual(minutesKey('lab-one'), minutesKey('lab-two'))
})

test('rescheduling a single event does not duplicate its record or hide a second simultaneous meeting', () => {
  const one = { ...meeting, repeat: undefined }
  const records = [startRecord(one)]
  const days = scheduledDays(november, [{ ...one, day: '2026-11-05' }, { ...one, id: 'second' }], records)
  assert.deepEqual(days.flatMap(cell => cell?.events ?? []).map(m => m.id), ['second'])
  assert.equal(records[0].event.day, '2026-11-04')
})

test('a follow-up draft is a single event for the participants, including the original organizer', () => {
  const record = startRecord({ ...meeting, day: '2026-12-30' })
  const draft = newDraft(record, 'v')
  assert.equal(draft.day, '2027-01-06')
  assert.equal(draft.followUpFor, record.id)
  assert.equal(draft.repeat, undefined)
  assert.equal(names(draft, { members: [{userId:'u',name:'김'}, {userId:'v',name:'박'}] }), '김 · 박')
  assert.deepEqual(draft.guests, ['u'])
  assert.equal(record.stage, 'live')
  assert.deepEqual(record.notes, [])
})

test('GO limits search to readable, enabled archive entries for the current account', () => {
  const shared = { name: 'Report.pdf', ownerId:'v', aiSearch:true, aiAudience:'all', visibility:'all' }
  const mine = { ...shared, ownerId:'u', visibility:'private', aiAudience:'private' }
  const files = [shared, mine, { ...shared, visibility:'private' }, { ...shared, aiAudience:'participants' },
    { ...mine, aiSearch:false }, { ...shared, deletedAt:'2026-01-01' }]
  assert.deepEqual(references(files, 'u', ' report '), [shared, mine])
  assert.deepEqual(references(files, 'u', 'other'), [])
})
