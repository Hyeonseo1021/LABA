import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement } from 'react'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
import { startRecord } from '../src/meetingRecords.ts'

const { window } = new JSDOM('<main></main>')
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true })
const { createRoot } = await import('react-dom/client')
const vite = await createServer({
  configFile: false, appType: 'custom', server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(async () => {
  window.close()
  await vite.close()
})

const lab = { name: '공동연구실', members: [{ userId: 'a', name: '김하늘' }, { userId: 'b', name: '이수민' }] }
const event = { id: 'one', title: '결과 세미나', day: '2026-12-28', time: '11:00', endTime: '12:00',
  place: '세미나실', kind: '세미나', research: '태양광 발전량 예측', ownerId: 'a', guests: ['b'] }
const task = { title: '실험 결과 검토', assignee: '김하늘', due: '2027-01-02', done: true }

async function render(t, fields, links = {}) {
  const { MinutesDocument } = await vite.ssrLoadModule('/src/MinutesDocument.tsx')
  const root = createRoot(document.querySelector('main'))
  t.after(() => act(() => root.unmount()))
  const record = { ...startRecord(event), stage: 'saved', ...fields }
  await act(() => root.render(createElement(MinutesDocument, { lab, record, ...links })))
  return document.querySelector('.minutes-document')
}

test('기존 단일 업무와 원래 회의의 연구, 일시, 참석자를 인쇄한다', async t => {
  const doc = await render(t, { task })
  for (const value of [event.title, event.research, event.place, '2026년 12월 28일', '11:00', '12:00', '이수민', task.title]) {
    assert.ok(doc.textContent.includes(value), value)
  }
  assert.equal(doc.querySelectorAll('tbody tr').length, 1)
})

test('완료된 업무와 미완료 업무를 모두 인쇄하고 연결된 회의와 예약 상태를 구분한다', async t => {
  const doc = await render(t, { tasks: [task, { ...task, title: '추가 실험', assignee: '', due: '', done: false }] }, {
    previous: { ...event, title: '실험 계획' },
    next: { ...event, day: '2027-01-04', title: '분석 결과 공유' }, nextStatus: '예약 완료',
  })
  const rows = doc.querySelectorAll('tbody tr')
  assert.equal(rows.length, 2)
  for (const value of [task.title, task.assignee, task.due, '완료']) assert.ok(rows[0].textContent.includes(value))
  for (const value of ['추가 실험', '미정', '미완료']) assert.ok(rows[1].textContent.includes(value))
  for (const value of ['실험 계획', '분석 결과 공유', '2027년 1월 4일', '예약 완료']) assert.ok(doc.textContent.includes(value))
})

test('동명이인 업무 담당자는 인쇄할 때도 업무 목록과 같은 구분을 사용한다', async t => {
  const duplicate = { userId: 'c', name: '김하늘', department: '전산학과' }
  const doc = await render(t, { tasks: [{ ...task, assigneeId: 'a' }, { ...task, assigneeId: 'c' }] },
    { lab: { ...lab, members: [...lab.members, duplicate] } })
  const labels = [...doc.querySelectorAll('tbody td:nth-child(2)')].map(cell => cell.textContent)
  assert.deepEqual(labels, ['김하늘 (1)', '김하늘 (전산학과 · 2)'])
})

test('긴 결정 사항과 발언의 줄바꿈을 유지하고 HTML처럼 보이는 입력도 일반 텍스트로 처리한다', async t => {
  const decision = '실험을 진행한다.\n'.repeat(250)
  const body = '<img src="private">\n' + '한글'.repeat(1800)
  const doc = await render(t, { decision, notes: [{ author: '이수민', elapsed: 3672, body }] })
  assert.ok(doc.textContent.includes(decision))
  assert.ok(doc.textContent.includes(body))
  assert.ok(doc.textContent.includes('61:12'))
  assert.equal(doc.querySelector('img'), null)
})
