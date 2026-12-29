import { test } from 'node:test'
import assert from 'node:assert/strict'
import { retireExamples } from '../src/legacyDirectory.ts'
import { createLab } from './fixtures.mjs'
import { archiveKey, buildTree, readList, withoutExamples } from '../src/data.ts'

const visible = data => data.labs.filter(lab => !lab.retiredSample).map(lab => lab.id)

function setup() {
  // 이전 PC에 남은 자료는 당시의 초대 목록을 포함한다.
  const data = { accounts: [{ id: 'owner', name: '대표자' }], session: 'owner', labs: [], invites: [] }
  const first = createLab(data, 'GoLab', '순천대학교')
  data.labs[0].sample = true
  const second = createLab(data, 'SSLab', '순천대학교')
  const saved = new Map()
  const storage = {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  }
  return { data, storage, first, second }
}

test('a new workspace has no default projects, records or events', () => {
  const { storage } = setup()
  assert.deepEqual(buildTree([], []), [])
  for (const key of ['laba.projects.v1.x', 'laba.meetings.v1.x', archiveKey('x')]) {
    assert.deepEqual(readList(key, storage), [])
    assert.equal(storage.getItem(key), null)
  }
})

test('an untouched legacy pair returns to first use without losing the account', () => {
  const { data, storage, first } = setup()
  const demos = Array.from({ length: 7 }, (_, i) => ({ id: 'demo-' + (i+1), deletedAt: i===6 ? 'date' : undefined }))
  storage.setItem(archiveKey(first), JSON.stringify(demos))
  assert.equal(retireExamples(data, storage), true)
  assert.deepEqual(readList(archiveKey(first), storage), [])
  assert.equal(data.session, 'owner')
  assert.equal(data.labs.length, 2)
  assert.deepEqual(visible(data), [])
  assert.equal(retireExamples(data, storage), false)
})

test('user records including trash, invitations, and identically named manual labs survive cleanup', () => {
  const { data, storage, first, second } = setup()
  const manual = createLab(data, 'GoLab', '순천대학교')
  data.invites.push({ labId: second, code: 'CODE' })
  const real = [{ id: 'file', name: '회의록', ownerId: 'owner' }, { id: 'file2', deletedAt: 'date' }]
  storage.setItem(archiveKey(first), JSON.stringify([{ id: 'demo-1', name: '회의록' }, ...real]))
  retireExamples(data, storage)
  assert.deepEqual(readList(archiveKey(first), storage), real)
  assert.deepEqual(visible(data), [first, second, manual])
  assert.deepEqual(withoutExamples([{ id: 'demo-1', ownerId: 'owner' }, { id: 'demo-8' }]).length, 2)
})

test('manual projects and actual records are grouped by year and project without duplicating names', () => {
  const project = { year: 2025, project: '연구', research: ['분석'] }
  const file = { year: 2025, project: '연구', research: '분석' }
  assert.deepEqual(buildTree([project], [file, { ...file, year: 2026 }, { ...file, research: '설계' }]),
    [{ ...project, year: 2026 }, { ...project, research: ['분석', '설계'] }])
  assert.deepEqual(project.research, ['분석'])
})

test('unreadable stored records never get replaced with an empty list', () => {
  const { data, storage, first } = setup()
  storage.setItem(archiveKey(first), 'broken')
  assert.throws(() => retireExamples(data, storage))
  assert.equal(storage.getItem(archiveKey(first)), 'broken')
  assert.equal(visible(data).length, 2)
})
