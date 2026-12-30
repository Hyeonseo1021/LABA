import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const url = 'golab://bundle/index.html'
function fixture(overrides = {}) {
  const { createMinutesExporter } = require('../desktop/minutes-export.cjs')
  const mainFrame = { url }
  const sender = { mainFrame, printToPDF: async () => Buffer.from('%PDF-example') }
  const event = { sender, senderFrame: mainFrame }
  const options = {
    appUrl: url, documents: 'docs', choose: async () => ({ canceled: true }), ...overrides,
  }
  return { event, run: createMinutesExporter(options) }
}

test('회의록을 A4 PDF로 만들고 사용자가 선택한 PDF 경로에만 기록한다', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'laba-minutes-test-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const filePath = join(folder, '회의록.pdf')
  const { event, run } = fixture({ choose: async (sender, options) => {
    assert.equal(sender, event.sender)
    assert.equal(options.defaultPath, join('docs', '회의록_2027-02-01_실험_계획.pdf'))
    assert.equal(options.filters[0].extensions[0], 'pdf')
    return { canceled: false, filePath }
  } })
  event.sender.printToPDF = async options => {
    assert.equal(options.pageSize, 'A4')
    assert.ok(options.preferCSSPageSize)
    return Buffer.from('%PDF-example')
  }
  assert.equal(await run(event, '2027-02-01_실험/계획'), 'saved')
  assert.equal(await readFile(filePath, 'utf8'), '%PDF-example')
})

test('저장을 취소하면 파일을 만들지 않고 재시도를 허용한다', async () => {
  const { event, run } = fixture()
  assert.equal(await run(event, '회의'), 'cancelled')
  assert.equal(await run(event, '회의'), 'cancelled')
})

test('신뢰하지 않는 프레임과 다른 확장자 요청은 거부한다', async () => {
  const { event, run } = fixture({choose: async () => ({canceled:false, filePath:'wrong.docx'})})
  assert.equal(await run({...event, senderFrame:{url}}, '회의'), 'failed')
  assert.equal(await run(event, '회의'), 'failed')
  event.senderFrame.url = 'https://example.test/'
  assert.equal(await run(event, '회의'), 'failed')
})

test('출력 중에는 중복 호출을 막고 실패 후에는 잠금을 해제한다', async () => {
  const { event, run } = fixture()
  const first = run(event, '안건')
  assert.equal(await run(event, '안건'), 'failed')
  assert.equal(await first, 'cancelled')
  event.sender.printToPDF = async () => { throw new Error('unavailable') }
  assert.equal(await run(event, '회의'), 'failed')
  event.sender.printToPDF = async () => Buffer.from('pdf')
  assert.equal(await run(event, '회의'), 'cancelled')
})
