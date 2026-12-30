import { test } from 'node:test'
import assert from 'node:assert/strict'
import { noticeList, progressList, taskList } from '../src/dashboardStore.ts'

function memory() {
  const saved = new Map()
  return { saved, getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) }
}

test('dashboard records are added, changed and removed per lab and account', async () => {
  const storage = memory()
  const notices = noticeList('lab', storage)
  await notices.put({ id: '1', title: '첫 공지' })
  await notices.put({ id: '2', title: '새 공지' })
  assert.deepEqual((await notices.put({ id: '1', title: '고친 공지' })).map(n => n.title), ['새 공지', '고친 공지'])
  assert.deepEqual((await notices.remove('2')).map(n => n.id), ['1'])
  assert.deepEqual(await noticeList('another', storage).load(), [])

  const tasks = taskList('lab', 'u', storage)
  await tasks.put({ id: 'a' })
  assert.deepEqual((await tasks.put({ id: 'b' })).map(t => t.id), ['a', 'b'])
  assert.deepEqual(await taskList('lab', 'other', storage).load(), [])
})

test('the dashboard keeps using the previous storage keys and never overwrites unreadable records', async () => {
  const storage = memory()
  storage.setItem('laba.progress.v1.lab', '[{"id":"s","percent":40,"due":""}]')
  assert.equal((await progressList('lab', storage).load())[0].percent, 40)
  storage.setItem('laba.notices.v1.lab', 'broken')
  await assert.rejects(noticeList('lab', storage).load())
  await assert.rejects(noticeList('lab', storage).put({ id: '1' }))
  assert.equal(storage.getItem('laba.notices.v1.lab'), 'broken')
})

test('an undone delete returns to its previous place', async () => {
  const notices = noticeList('lab', memory())
  for (const id of ['1', '2', '3']) await notices.put({ id })
  await notices.remove('2')
  assert.deepEqual((await notices.put({ id: '2' }, 1)).map(n => n.id), ['3', '2', '1'])
})
