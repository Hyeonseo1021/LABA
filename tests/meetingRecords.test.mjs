import test from 'node:test'
import assert from 'node:assert/strict'
import { asDate, minutesKey, names, newDraft, references, scheduledDays, startRecord, when } from '../src/meetingRecords.ts'

const meeting = { id: 'weekly', day: '2026-11-04', time: '10:00', kind: '세미나', title: '연구 검토', ownerId: 'u', guests: ['v'], repeat: 'weekly', place: '' }
const november = asDate(meeting.day)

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
