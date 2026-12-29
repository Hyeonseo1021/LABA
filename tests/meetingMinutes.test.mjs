import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
import { act, createElement } from 'react'
import { asDate, minutesKey, startRecord } from '../src/meetingRecords.ts'

const { window } = new JSDOM('<div id="root"></div>', { url: 'https://example.test' })
window.HTMLDialogElement.prototype.showModal = function () { this.open = true }
window.HTMLDialogElement.prototype.close = function () { this.open = false }
Object.assign(globalThis, {
  window, document: window.document, localStorage: window.localStorage, FormData: window.FormData,
  IS_REACT_ACT_ENVIRONMENT: true,
})
const { createRoot } = await import('react-dom/client')
const vite = await createServer({
  configFile: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  plugins: [{
    name: 'offline-meetings', enforce: 'pre',
    load(id) {
      if (id.endsWith('/src/server.ts')) return 'export const confirmCode = null, requestCode = null'
    },
  }],
})
after(async () => {
  window.close()
  await vite.close()
})
const Meetings = (await vite.ssrLoadModule('/src/Meetings.tsx')).default
const lab = { id: 'lab', members: [{ userId: 'a', name: '연구원 A' }, { userId: 'b', name: '연구원 B' }] }
const meeting = {
  id: 'seminar', title: '주간 세미나', kind: '세미나', day: '2026-12-29', time: '10:00',
  ownerId: 'a', guests: ['b'], place: '회의실',
}
const key = minutesKey(lab.id)
const record = () => JSON.parse(localStorage.getItem(key))[0]
const calendarKey = 'laba.meetings.v1.' + lab.id
const calendar = () => JSON.parse(localStorage.getItem(calendarKey))
const find = selector => {
  const element = document.querySelector(selector)
  assert.ok(element, selector)
  return element
}
const click = async (label, scope = document) => {
  const button = [...scope.querySelectorAll('button')].find(b => !b.disabled && b.textContent.trim() === label)
  assert.ok(button, label)
  await act(() => button.click())
}
const fill = async (selector, value) => {
  const input = find(selector)
  await act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value)
    input.dispatchEvent(new window.Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}
const openHistory = async () => act(() => find('.meet-history button').click())
const dialog = () => find('dialog[open]:last-of-type')
const failNextWrite = t => t.mock.method(window.Storage.prototype, 'setItem', () => {
  throw new Error('Storage full')
}, { times: 1 })

async function openMinutes(t, changes = {}) {
  const original = {
    ...startRecord(meeting), stage: 'saved', decision: '결과 비교', reviewed: true, confirmed: true, ...changes,
  }
  localStorage.setItem(key, JSON.stringify([original]))
  localStorage.setItem(calendarKey, JSON.stringify([meeting]))
  const root = createRoot(find('#root'))
  t.after(async () => { await act(() => root.unmount()) })
  const render = () => root.render(createElement(Meetings, {
    lab, meetings: calendar(), userId: 'a', now: asDate(meeting.day), projects: [], items: [],
    save(next) {
      localStorage.setItem(calendarKey, JSON.stringify(next))
      render()
    },
  }))
  await act(render)
  await openHistory()
  return original
}

test('reading a completed checklist never reopens the minutes or clears confirmations', async t => {
  const original = await openMinutes(t)
  await click('마무리 체크리스트')
  assert.equal(find('.meet-info h1').textContent, '회의 마무리 체크리스트')
  await click('회의 일정으로')
  assert.equal(find('.meet-history small').textContent, '12월 29일')
  assert.deepEqual(record(), original)

  await openHistory()
  await click('마무리 체크리스트')
  await click('이름 수정')
  await click('이름 저장')
  await click('회의록 읽기 · 수정')
  await click('수정본 저장')
  await click('회의록으로 이동')
  assert.equal(find('.meet-info h1').textContent, meeting.title)
  assert.deepEqual(record(), original)
})

test('only a changed field resets its own confirmation', async t => {
  await openMinutes(t)
  await click('마무리 체크리스트')
  await click('이름 수정')
  await fill('dialog input', '새 이름')
  await click('이름 저장')
  assert.equal(record().confirmed, false)
  assert.equal(record().reviewed, true)
  await click('이 이름으로 확인')
  await click('회의록 읽기 · 수정')
  await fill('dialog textarea', '새 결정')
  await click('수정본 저장')
  assert.equal(record().confirmed, true)
  assert.equal(record().reviewed, false)
  assert.equal(record().decision, '새 결정')
  assert.equal(record().event.title, '새 이름')
})

test('finishing after booking saves the minutes, not a second appointment', async t => {
  await openMinutes(t, { stage: 'review' })
  await click('일정 확인 · 예약')
  await click('일정에 추가')
  assert.equal(record().stage, 'review')
  assert.equal(calendar().length, 2)
  assert.equal(calendar()[1].followUpFor, record().id)
  await click('회의록 완료', dialog())
  assert.equal(record().stage, 'saved')
  assert.ok(find('.meet-minutes'))
  assert.equal(document.querySelector('dialog'), null)
  await click('예약 내역 보기')
  assert.doesNotMatch(dialog().textContent, /회의록 완료|검토 계속하기/)
  await click('회의 일정으로', dialog())
  assert.equal(find('.meet-history small').textContent, '12월 29일')
  assert.equal(calendar().length, 2)
})

test('continuing review keeps the booking and reopening its details does not ask again', async t => {
  const original = await openMinutes(t, { stage: 'review' })
  await click('일정 확인 · 예약')
  await click('일정에 추가')
  await click('검토 계속하기', dialog())
  assert.equal(document.querySelector('dialog'), null)
  assert.match(find('.meet-checklist').textContent, /예약 완료/)
  await click('회의 일정으로')
  assert.equal(find('.meet-history small').textContent, '마무리 중')
  await openHistory()
  await click('예약 내역 보기')
  assert.doesNotMatch(dialog().textContent, /회의록 완료|검토 계속하기/)
  assert.deepEqual(record(), original)
  assert.equal(calendar().length, 2)
})

test('dismissing the confirmation keeps a first review open', async t => {
  await openMinutes(t, { stage: 'review' })
  await click('일정 확인 · 예약')
  await click('일정에 추가')
  await act(() => { dialog().dispatchEvent(new window.Event('cancel', { cancelable: true })) })
  assert.equal(document.querySelector('dialog'), null)
  assert.equal(record().stage, 'review')
  assert.match(find('.meet-checklist').textContent, /예약 완료/)
})

test('booking from a reopened checklist never asks to finish saved minutes again', async t => {
  const original = await openMinutes(t)
  await click('마무리 체크리스트')
  await click('일정 확인 · 예약')
  await click('일정에 추가')
  assert.doesNotMatch(dialog().textContent, /회의록 완료|검토 계속하기/)
  await click('회의 일정으로', dialog())
  assert.deepEqual(record(), original)
  assert.equal(calendar().length, 2)
})

test('a failed booking keeps the form, and retrying a failed completion only saves minutes', async t => {
  await openMinutes(t, { stage: 'review' })
  await click('일정 확인 · 예약')
  await fill('dialog input[name=title]', '실험 결과 확인')
  failNextWrite(t)
  await click('일정에 추가')
  assert.match(dialog().textContent, /일정을 저장하지 못했습니다/)
  assert.deepEqual(calendar(), [meeting])
  await click('닫기', dialog().querySelector('footer'))
  assert.equal(find('dialog input[name=title]').value, '실험 결과 확인')
  await click('일정에 추가')
  const booked = calendar()
  assert.equal(booked.length, 2)
  assert.equal(booked[1].title, '실험 결과 확인')
  failNextWrite(t)
  await click('회의록 완료', dialog())
  assert.match(dialog().textContent, /회의록을 저장하지 못했습니다/)
  assert.equal(record().stage, 'review')
  await click('닫기', dialog().querySelector('footer'))
  await click('회의록 완료', dialog())
  assert.equal(record().stage, 'saved')
  assert.deepEqual(calendar(), booked)
})
