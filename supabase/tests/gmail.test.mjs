import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { gmailLogin, promptLogin, verifyGmail, withMailConfig } from '../scripts/setup-gmail.mjs'

const sample = gmailLogin(' Laba.Test@Gmail.com ', 'abcd efgh ijkl mnop')

test('발신 Gmail 주소와 앱 비밀번호 형식을 검사하고 표시용 공백을 제거한다', () => {
  assert.equal(sample.user, 'laba.test@gmail.com')
  assert.equal(sample.pass, 'abcdefghijklmnop')
  assert.throws(() => gmailLogin('person@example.org', sample.pass), /gmail\.com/)
  assert.throws(() => gmailLogin(sample.user, '123456'), /앱 비밀번호/)
})

test('설정 창의 비밀번호 입력과 붙여넣기가 화면에 표시되지 않는다', async () => {
  const input = new PassThrough()
  const output = new PassThrough()
  input.isTTY = true
  let text = ''
  output.on('data', chunk => { text += chunk })
  const login = promptLogin(input, output)
  input.write(sample.user + '\r')
  await new Promise(resolve => setImmediate(resolve))
  assert.match(text, /앱 비밀번호 16자리/)
  const before = text
  input.write('abcd efgh ijkl mnop\r')
  assert.deepEqual(await login, sample)
  assert.equal(text.slice(before.length).trim(), '')
})

test('TLS로 로그인만 확인하고 실패 메시지에는 인증 정보를 노출하지 않는다', async () => {
  let closed = 0
  const transport = options => {
    assert.equal(options.host, 'smtp.gmail.com')
    assert.equal(options.port, 465)
    assert.equal(options.secure, true)
    assert.deepEqual(options.auth, sample)
    return { verify: async () => true, close: () => closed++ }
  }
  await verifyGmail(sample, transport)
  await assert.rejects(verifyGmail(sample, options => ({
    ...transport(options),
    verify: async () => { throw Object.assign(Error(sample.pass), { code: 'EAUTH' }) },
  })), error => error.message.includes('Gmail 인증에 실패') && !error.message.includes(sample.pass))
  assert.equal(closed, 2)
})

test('가입과 비밀번호 재설정에 같은 코드 서식을 쓰고 임시 폴더에 비밀번호를 쓰지 않는다', () => {
  const dir = withMailConfig(cwd => {
    const config = readFileSync(join(cwd, 'supabase/config.toml'), 'utf8')
    const sections = config.split(/(?=^\[)/m)
    assert.match(config, /^otp_length = 6$/m)
    assert.match(config, /^otp_expiry = 600$/m)
    assert.match(config, /^enable_confirmations = true$/m)
    assert.match(config, /^max_frequency = "1m"$/m)
    assert.match(config, /^email_sent = 15$/m)
    assert.match(config, /^pass = "env\(LABA_GMAIL_APP_PASSWORD\)"$/m)
    assert.match(config, /^host = "smtp.gmail.com"$/m)
    for (const kind of ['confirmation', 'magic_link']) {
      const template = sections.find(section => section.startsWith('[auth.email.template.' + kind + ']'))
      const path = template.match(/content_path = "([^"]+)"/)[1]
      const body = readFileSync(join(cwd, path), 'utf8')
      assert.equal(body.match(/{{.*?}}/g)?.join(), '{{ .Token }}')
      assert.match(body, /10분/)
      assert.match(body.replace('{{ .Token }}', '012345'), />012345</)
    }
    return cwd
  })
  assert.ok(!existsSync(dir))
})
