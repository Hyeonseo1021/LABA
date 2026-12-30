import { after } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
import { act, createElement } from 'react'
import { asDate, minutesKey, newDraft, startRecord } from '../src/meetingRecords.ts'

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
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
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
  ownerId: 'a', guests: ['b'], place: '회의실', online: false,
}
const draft = { ...newDraft(startRecord(meeting), 'a'), title: '결과 발표', day: '2026-12-31', time: '14:00' }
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
const openHistory = async () => act(() => find('.meet-history .meet-scroll button').click())
const dialog = () => find('dialog[open]:last-of-type')
const failNextWrite = t => t.mock.method(window.Storage.prototype, 'setItem', () => {
  throw new Error('Storage full')
}, { times: 1 })

async function openMinutes(t, changes = {}, props = {}, related = []) {
  const original = {
    ...startRecord(meeting), stage: 'saved', decision: '결과 비교', reviewed: true, confirmed: true, ...changes,
  }
  localStorage.setItem(key, JSON.stringify([original, ...related]))
  localStorage.setItem(calendarKey, JSON.stringify([meeting]))
  const root = createRoot(find('#root'))
  t.after(async () => { await act(() => root.unmount()) })
  const render = () => root.render(createElement(Meetings, {
    lab, meetings: calendar(), userId: 'a', now: asDate(meeting.day), projects: [], items: [], ...props,
    save(next) {
      localStorage.setItem(calendarKey, JSON.stringify(next))
      render()
    },
  }))
  await act(render)
  const entry = [...document.querySelectorAll('.meet-history .meet-scroll button')].find(button =>
    button.querySelector('strong').textContent === original.event.title)
  assert.ok(entry)
  await act(() => entry.click())
  return original
}

export { openMinutes, meeting, draft, calendar, record, find, click, fill, openHistory, dialog, failNextWrite }
