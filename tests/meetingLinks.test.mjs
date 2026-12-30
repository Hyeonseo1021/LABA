import { test } from 'node:test'
import assert from 'node:assert/strict'
import { act } from 'react'
import { openMinutes, meeting, find, click, fill, dialog } from './meetingHarness.mjs'
import { startRecord } from '../src/meetingRecords.ts'

const linked = {
  ...startRecord({ ...meeting, id: 'later', day: '2027-01-06', title: '다음 연구 회의', followUpFor: meeting.id }),
  stage: 'saved', decision: '2차 실험 준비',
  tasks: [{ title: '초록 제출', due: '2027-01-31', assignee: '연구원 B', done: false }],
}

test('삭제된 일정의 후속 회의록도 양방향 연결되며 열어 둔 회의의 내용만 보인다', async t => {
  await openMinutes(t, {}, {}, [linked])
  await click('다음 회의록 보기')
  assert.equal(find('.meet-info h1').textContent, linked.event.title)
  assert.match(find('.meet-minutes').textContent, /2차 실험 준비/)
  await click('회의록 수정')
  assert.equal(find('dialog textarea').value, linked.decision)
  await click('취소')
  await click('이전 회의록 보기')
  assert.equal(find('.meet-info h1').textContent, meeting.title)
  assert.doesNotMatch(document.body.textContent, /2차 실험 준비/)
  assert.doesNotMatch(document.body.textContent, /다음 회의 예약/)
})

test('연구별 전체 목록에서 검색하고 회의록을 다시 열어도 검색어와 날짜 조건이 남는다', async t => {
  await openMinutes(t, {}, {}, [linked])
  await click('회의 일정으로')
  await click('회의록 전체 보기')
  await fill('[aria-label="회의록 검색"]', '초록')
  await fill('[aria-label="시작일"]', '2027-01-05')
  assert.equal(document.querySelectorAll('.history-entries button').length, 1)
  await act(() => find('.history-entries button').click())
  assert.equal(find('.meet-info h1').textContent, linked.event.title)
  await click('회의록 목록으로')
  assert.equal(find('[aria-label="회의록 검색"]').value, '초록')
  assert.equal(find('[aria-label="시작일"]').value, '2027-01-05')
})

test('후속 회의록을 작성 중이면 이전 기록에서 진행 중 회의로 이동한다', async t => {
  await openMinutes(t, {}, {}, [{ ...linked, stage:'live' }])
  await click('다음 회의 이어하기')
  await fill('.meet-note-form textarea', '입력 중')
  await click('이전 회의록')
  assert.match(dialog().textContent, /결과 비교/)
  await click('닫기', dialog().querySelector('footer'))
  assert.equal(find('.meet-note-form textarea').value, '입력 중')
})

test('PDF 저장은 현재 회의의 내용을 전달하고 완료 후 출력용 문서를 제거한다', async t => {
  await openMinutes(t, {}, {}, [linked])
  let copied
  window.labaMinutes = { savePdf: async name => {
    copied = { name, text: find('body > .minutes-document').textContent }
    return 'saved'
  } }
  t.after(() => { delete window.labaMinutes })
  await click('PDF 내보내기')
  assert.match(copied.name, /주간 세미나/)
  assert.match(copied.text, /결과 비교/)
  assert.match(copied.text, /다음 연구 회의/)
  assert.doesNotMatch(copied.text, /2차 실험 준비/)
  assert.equal(document.querySelector('.minutes-document'), null)
})

test('PDF 저장 취소는 오류로 표시하지 않고 실패할 때는 다시 시도할 수 있다', async t => {
  await openMinutes(t)
  window.labaMinutes = { savePdf: async () => 'cancelled' }
  t.after(() => { delete window.labaMinutes })
  await click('PDF 내보내기')
  assert.equal(document.querySelector('[role=alert]'), null)
  window.labaMinutes.savePdf = async () => { throw Error('no write') }
  await click('PDF 내보내기')
  assert.ok(find('[role=alert]'))
  assert.equal(document.querySelector('.minutes-document'), null)
  window.labaMinutes.savePdf = async () => 'saved'
  await click('PDF 내보내기')
  assert.equal(document.querySelector('[role=alert]'), null)
})
