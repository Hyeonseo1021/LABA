import { test } from 'node:test'
import assert from 'node:assert/strict'
import { commentList } from '../src/dashboardStore.ts'
import { linkedEvents, noticeEvent } from '../src/noticeEvent.ts'

test('a calendar entry made from a notice uses only the existing event fields', () => {
  const event = noticeEvent('m', 'u', '[연구] 발표회', { title: '발표회', day: '2026-10-28', time: '14:00', endTime: '17:00', place: '301호', kind: '세미나', reminder: 60 })
  assert.deepEqual(event, { id: 'm', ownerId: 'u', kind: '세미나', title: '발표회', day: '2026-10-28', time: '14:00', endTime: '17:00', place: '301호', online: false, guests: [], reminder: 60, memo: '원본 공지: [연구] 발표회' })
})

test('only entries that still exist and are visible count as linked', () => {
  assert.deepEqual(linkedEvents({ meetingIds: ['a', 'gone'] }, [{ id: 'a' }, { id: 'b' }]), [{ id: 'a' }])
  assert.deepEqual(linkedEvents({}, [{ id: 'a' }]), [])
})

test('comments are stored per lab in the order written', async () => {
  const saved = new Map()
  const storage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) }
  await commentList('lab', storage).put({ id: '1' })
  await commentList('lab', storage).put({ id: '2' })
  assert.deepEqual((await commentList('lab', storage).remove('1')).map(c => c.id), ['2'])
  assert.ok(saved.has('laba.comments.v1.lab'))
})
