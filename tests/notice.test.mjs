import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterNotices, heading, pageNumbers, sortNotices, upcoming, visibleNotices, weekSummary } from '../src/notice.ts'

const notice = (id, extra = {}) => ({ id, title: id, body: '', author: '홍길동', read: [], ...extra })
const old = notice('old')

test('notices saved before the new fields still show and filter as general', () => {
  assert.equal(heading(old), 'old')
  assert.equal(heading(notice('안전교육', { category: '행정' })), '[행정] 안전교육')
  const all = [old, notice('b', { urgent: true, category: '연구', body: 'GPU 서버' })]
  assert.deepEqual(filterNotices(all, '전체', '').map(n => n.id), ['old', 'b'])
  assert.deepEqual(filterNotices(all, '일반', '').map(n => n.id), ['old'])
  assert.deepEqual(filterNotices(all, '연구', 'gpu').map(n => n.id), ['b'])
  assert.deepEqual(filterNotices(all, '전체', '[연구]').map(n => n.id), ['b'])
})

test('sorting keeps undated notices last and drafts stay with their author', () => {
  const all = [old, notice('a', { createdAt: '2026-12-01T00:00:00Z', read: ['x', 'y'] }), notice('b', { createdAt: '2026-12-02T00:00:00Z' })]
  assert.deepEqual(sortNotices(all, 'new').map(n => n.id), ['b', 'a', 'old'])
  assert.deepEqual(sortNotices(all, 'views').map(n => n.id), ['a', 'b', 'old'])
  const draft = notice('d', { draft: true, authorId: 'me' })
  assert.equal(visibleNotices([draft], 'me').length, 1)
  assert.equal(visibleNotices([draft], 'other').length, 0)
})

test('page numbers shorten long ranges', () => {
  assert.deepEqual(pageNumbers(1, 1), [1])
  assert.deepEqual(pageNumbers(1, 6), [1, 2, '…', 6])
  assert.deepEqual(pageNumbers(4, 6), [1, '…', 3, 4, 5, 6])
})

test('the weekly summary runs Monday to Sunday and upcoming events skip the past and drafts', () => {
  const all = [
    notice('new', { createdAt: '2026-12-28T12:00:00', eventDay: '2027-01-05' }),
    notice('before', { createdAt: '2026-12-27T12:00:00', eventDay: '2026-12-30', read: ['me'] }),
    notice('today', { eventDay: '2026-12-31', eventTime: '14:00' }),
    notice('draft', { draft: true, createdAt: '2026-12-31T12:00:00', eventDay: '2027-01-01' }),
  ]
  assert.deepEqual(weekSummary(all, 'me', new Date('2026-12-31T12:00:00')), { from: '2026-12-28', to: '2027-01-03', fresh: 1, unread: 2 })
  assert.deepEqual(upcoming(all, '2026-12-31').map(n => n.id), ['today', 'new'])
})
