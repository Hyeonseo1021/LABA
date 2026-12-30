import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'
import { act, createElement } from 'react'

const { window } = new JSDOM('<form></form>')
const { document } = window
Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true })
const { createRoot } = await import('react-dom/client')
const vite = await createServer({
  configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(async () => {
  window.close()
  await vite.close()
})
const presenters = [{ userId: 'a', name: '연구원 A' }, { userId: 'b', name: '연구원 B' }]
const materials = [{ id: 'p1', name: '분석 결과' }, { id: 'p2', name: '추가 실험' }]
const first = { presenterId: 'a', materialIds: ['p1'] }
const second = { presenterId: 'b', materialIds: [] }
const control = label => {
  const element = document.querySelector('[aria-label="' + label + '"]')
  assert.ok(element, label)
  return element
}
const choose = async (label, value) => {
  const select = control(label)
  await act(() => {
    select.value = value
    select.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
}
const click = async label => act(() => control(label).click())

async function editor(t, initial) {
  const { SeminarPlan } = await vite.ssrLoadModule('/src/SeminarPlan.tsx')
  const root = createRoot(document.querySelector('form'))
  t.after(() => act(() => root.unmount()))
  let talks = initial
  const render = () => root.render(createElement(SeminarPlan, {
    presenters, materials, talks, onChange(next) { talks = next; render() },
  }))
  await act(render)
  return () => talks
}

test('발표자를 선택하면 순서 끝에 추가되고 중복 선택할 수 없다', async t => {
  const plan = await editor(t, [first])
  await choose('발표자 추가', 'b')
  assert.deepEqual(plan(), [first, second])
  assert.equal(control('발표자 추가').disabled, true)
})

test('발표 순서를 바꿔도 자료는 기존 발표자와 함께 이동한다', async t => {
  const plan = await editor(t, [first, second])
  await click('연구원 B 위로 이동')
  assert.deepEqual(plan(), [second, first])
  assert.equal(control('연구원 B 위로 이동').disabled, true)
  assert.equal(control('연구원 A 아래로 이동').disabled, true)
})

test('한 발표자에게 여러 자료를 연결하되 같은 자료를 중복해서 연결할 수 없다', async t => {
  const plan = await editor(t, [first, second])
  const label = '연구원 A 발표 자료 연결'
  assert.equal(control(label).querySelector('option[value="p1"]'), null)
  await choose(label, 'p2')
  assert.deepEqual(plan(), [{ presenterId: 'a', materialIds: ['p1', 'p2'] }, second])
  assert.equal(control(label).disabled, true)
  assert.ok(control('연구원 B 발표 자료 연결').querySelector('option[value="p2"]'))
})

test('열람할 수 없는 자료 정보는 숨기되 다른 연결을 유지하면서 개별 해제할 수 있다', async t => {
  const plan = await editor(t, [{ ...first, materialIds: ['hidden-file', 'p1'] }])
  assert.doesNotMatch(document.body.innerHTML, /hidden-file/)
  await click('연구원 A 이용할 수 없는 자료 연결 해제')
  assert.deepEqual(plan(), [first])
})

test('참여자가 사라지면 신원을 숨기고 양식을 제출하지 않고 마지막 발표자까지 제외할 수 있다', async t => {
  const plan = await editor(t, [{ presenterId: 'hidden-presenter', materialIds: [] }])
  assert.doesNotMatch(document.body.innerHTML, /hidden-presenter/)
  assert.equal(document.querySelectorAll('button:not([type=button])').length, 0)
  await click('미참여 발표자 제외')
  assert.deepEqual(plan(), [])
})
