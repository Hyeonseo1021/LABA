import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { JSDOM } from 'jsdom'
import { as, createDatabase, id } from './database.mjs'

// React 폼과 RPC 인수를 실제 마이그레이션을 적용한 일회용 DB로 검사한다.
test('사업 단독 등록 → 연구 추가 → 링크 등록 → 검토 요청과 응답 → 연구명 변경', async (t) => {
  const db = await createDatabase()
  const lab = id(1),
    owner = id(2),
    reviewer = id(3)
  await db.exec(`
    insert into auth.users(id) values ('${owner}'),('${reviewer}');
    insert into labs(id,name) values ('${lab}','랩');
    insert into memberships(lab_id,user_id,name,role) values
      ('${lab}','${owner}','등록자','owner'),('${lab}','${reviewer}','검토자','member')`)
  const vite = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    configFile: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'test-server',
        enforce: 'pre',
        load(path) {
          if (path.endsWith('/src/server.ts'))
            return 'export const supabase=globalThis.testDb, saveProfile=null, confirmCode=null, requestCode=null, transferArchiveFile=globalThis.fakeUpload'
        },
      },
    ],
  })
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test' })
  const { window } = dom
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    FormData: window.FormData,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  })
  let actor = owner
  const queue = new Set()
  globalThis.fakeUpload = (key, file, signal, progress) => {
    signal.throwIfAborted()
    progress(0.55)
    const result = as(db, actor, "insert into storage.objects values ('archive',$1,$2,$3)", [
      key,
      actor,
      JSON.stringify({ size: file.size, mimetype: file.type }),
    ])
    queue.add(result)
    return result
  }
  globalThis.testDb = {
    storage: {
      from: () => ({
        remove(keys) {
          const result = as(
            db,
            actor,
            'delete from storage.objects where name=any($1)',
            [keys],
            'authenticated',
            'storage.object.delete_many'
          )
          queue.add(result)
          return result
        },
      }),
    },
    rpc(name, args) {
      assert.match(name, /^archive_[a-z_]+$/)
      const params = Object.keys(args).map((k, i) => {
        assert.match(k, /^[a-z_]+$/)
        return k + ' => $' + (i + 1)
      })
      return {
        abortSignal() {
          const result = as(
            db,
            actor,
            'select ' + name + '(' + params.join(',') + ') as value',
            Object.values(args)
          ).then((rows) => ({ data: rows[0].value, error: null }))
          queue.add(result)
          return result
        },
      }
    },
  }
  const { act, createElement } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.getElementById('root'))
  t.after(async () => {
    await act(() => root.unmount())
    window.close()
    await vite.close()
    await db.close()
  })
  const App = (await vite.ssrLoadModule('/src/App.tsx')).default
  const members = [
    { userId: owner, name: '등록자', role: '대표자' },
    { userId: reviewer, name: '검토자', role: '구성원' },
  ]
  const step = async (action) => {
    await act(async () => {
      action()
    })
    while (queue.size) {
      const calls = [...queue]
      queue.clear()
      await act(async () => {
        await Promise.all(calls)
      })
    }
  }
  const login = async (user) => {
    actor = user
    const space = { lab: { id: lab, name: '랩', members }, member: members.find((m) => m.userId === user) }
    await step(() =>
      root.render(createElement(App, { key: user, user: { id: user }, space, spaces: [space], actions: {} }))
    )
  }
  const element = (selector) => {
    const found = document.querySelector(selector)
    assert.ok(found, selector + ' / ' + document.body.textContent.slice(-380))
    return found
  }
  const click = (label) =>
    step(() => {
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.disabled)
      assert.ok(button, label + ' / ' + document.body.textContent.slice(-430))
      button.click()
    })
  const fill = (selector, value) =>
    step(() => {
      const el = element(selector)
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value)
      el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    })
  const chooseMember = async () => {
    await click('멤버 선택')
    await step(() => element('#people-options input:not(:disabled)').click())
    await click('추가')
  }
  await login(owner)
  await click('연구 아카이브')
  await click('사업 추가')
  await fill('[name=title]', '공동 프로젝트')
  await fill('[name=starts]', '2026-03-01')
  await fill('[name=ends]', '2026-12-31')
  await chooseMember()
  assert.match(document.body.textContent, /등록된 연구가 없습니다/)
  await click('연구 추가')
  await fill('[name=title]', '시범 연구')
  await chooseMember()
  await click('새 자료 추가')
  await click('링크 연결')
  await fill('input[placeholder="https://..."]', 'https://example.org')
  await fill('input[placeholder="자료명을 입력해 주세요"]', '분석 결과')
  await click('저장 전 확인')
  await click('저장하기')
  await click('분석 결과')
  await click('검토 요청')
  await fill('[name=reviewer]', reviewer)
  await click('검토 요청 보내기')
  await login(reviewer)
  await step(() => element('[aria-label="알림"]').click())
  await step(() => element('.archive-alert').click())
  await click('검토 완료')
  await step(() => element('dialog .button.dark').click())
  assert.match(element('.review-strip').textContent, /1 \/ 1명 완료/)
  await login(owner)
  await click('연구 아카이브')
  await step(() => element('.tree-research').click())
  await click('연구 관리')
  await fill('[name=title]', '이름 변경')
  await click('변경 저장')
  assert.equal(element('.list-heading h1').textContent, '이름 변경')
  assert.equal(element('.row-title').textContent, '분석 결과')
  await fill('[aria-label="자료 검색"]', '분석')
  await click('필터')
  await fill('[aria-label="AI 검색"]', 'yes')
  assert.equal(document.querySelector('tbody .row-title'), null)
  assert.match(element('.filter-chips').textContent, /AI 검색 · 허용/)
  await fill('[aria-label="AI 검색"]', 'no')
  assert.equal(element('.row-title').textContent, '분석 결과')
  await click('필터 초기화')
  assert.equal(element('[aria-label="자료 검색"]').value, '분석')
  await click('분석 결과')
  await click('자료 목록')
  assert.equal(element('[aria-label="자료 검색"]').value, '분석')
  assert.equal(element('.row-title').textContent, '분석 결과')
  await step(() => element('.tree-project .tree-branch button:last-child').click())
  await click('연구 추가')
  await fill('[name=title]', '이동 대상')
  await click('추가')
  const selectFile = () =>
    step(() => {
      const input = element('.file-drop input')
      Object.defineProperty(input, 'files', { value: [new window.File(['sample'], 'data.csv', { type: 'text/csv' })] })
      input.dispatchEvent(new window.Event('change', { bubbles: true }))
    })
  await click('새 자료 추가')
  await selectFile()
  assert.match(element('.upload-progress').textContent, /전송 완료/)
  await click('취소')
  assert.equal((await db.query('select * from storage.objects')).rows.length, 0)
  await click('새 자료 추가')
  await selectFile()
  await click('저장 전 확인')
  await click('저장하기')
  assert.equal(element('.row-title').textContent, 'data.csv')
  await step(() => element('.row-actions button').click())
  await click('자료 이동')
  await step(() => element('.move-options button').click())
  await click('선택한 연구로 이동')
  assert.equal(element('.list-heading h1').textContent, '이름 변경')
  await click('실행 취소')
  assert.equal(element('.list-heading h1').textContent, '이동 대상')
  await step(() => element('.row-actions button').click())
  await click('휴지통으로 이동')
  await step(() => element('.modal-footer button:last-child').click())
  await step(() => element('.trash-link').click())
  assert.equal(element('tbody .badge').textContent, 'D-30')
  await step(() => element('tbody input').click())
  await click('선택 항목 복구')
  assert.match(document.body.textContent, /휴지통이 비어 있습니다/)
})
