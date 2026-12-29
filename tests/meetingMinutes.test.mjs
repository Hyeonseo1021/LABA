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

async function openMinutes(t, changes = {}) {
  const original = {
    ...startRecord(meeting), stage: 'saved', decision: '결과 비교', reviewed: true, confirmed: true, ...changes,
  }
  localStorage.setItem(key, JSON.stringify([original]))
  const root = createRoot(find('#root'))
  t.after(async () => { await act(() => root.unmount()) })
  await act(() => root.render(createElement(Meetings, {
    lab, meetings: [meeting], userId: 'a', now: asDate(meeting.day), projects: [], items: [],
  })))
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
