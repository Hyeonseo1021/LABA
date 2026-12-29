import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import nodemailer from 'nodemailer'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = join(root, 'node_modules/supabase/dist/supabase.js')
const project = 'slqnftmsgetfkqemeujp'

export function gmailLogin(address, password) {
  const user = address.trim().toLowerCase()
  const pass = password.replace(/\s/g, '')
  if (!/^[a-z0-9]+(?:\.[a-z0-9]+)*@gmail\.com$/.test(user)) throw Error('발신용 @gmail.com 주소를 확인해 주세요.')
  if (!/^[a-z]{16}$/i.test(pass)) throw Error('Google에서 발급한 16자리 앱 비밀번호를 입력해 주세요.')
  return { user, pass }
}

export async function verifyGmail(auth, createTransport = nodemailer.createTransport) {
  const smtp = createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, auth,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  })
  try {
    await smtp.verify()
  } catch (error) {
    throw Error(error.code === 'EAUTH'
      ? 'Gmail 인증에 실패했습니다. 주소와 해당 계정에서 발급한 앱 비밀번호를 확인해 주세요.'
      : 'Gmail SMTP에 연결하지 못했습니다. 인터넷 연결과 465번 포트 접근을 확인해 주세요.')
  } finally {
    smtp.close()
  }
}

// 별도 작업 폴더에는 메일 관련 설정과 서식만 넣는다. 비밀번호는 CLI 자식 프로세스에만 전달한다.
export function withMailConfig(run) {
  const workdir = mkdtempSync(join(tmpdir(), 'laba-mail-'))
  try {
    mkdirSync(join(workdir, 'supabase/templates'), { recursive: true })
    copyFileSync(join(root, 'gmail.toml'), join(workdir, 'supabase/config.toml'))
    copyFileSync(join(root, 'templates/code.html'), join(workdir, 'supabase/templates/code.html'))
    return run(workdir)
  } finally {
    rmSync(workdir, { recursive: true, force: true })
  }
}

function config(action, auth) {
  const args = [cli, 'config', action, '--profile', 'supabase', '--output-format', 'json']
  if (action === 'validate') args.push('--resolve-env')
  else args.push('--remote=' + project)
  if (action === 'push') args.push('--yes')
  const env = { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1',
    LABA_GMAIL_ADDRESS: auth.user, LABA_GMAIL_APP_PASSWORD: auth.pass }
  delete env.SUPABASE_CLI_BINARY_OVERRIDE
  const result = withMailConfig(cwd => spawnSync(process.execPath, args, {
    cwd, env, encoding: 'utf8', timeout: 90000, windowsHide: true,
  }))
  if (result.status !== 0) {
    if (action === 'validate') throw Error('메일 설정 파일과 백엔드 의존성을 확인해 주세요.')
    if (action === 'push') throw Error('설정 저장 결과를 확인하지 못했습니다. Supabase의 Authentication → Email을 확인해 주세요.')
    throw Error('Supabase 설정을 조회하지 못했습니다. 인터넷 연결과 Supabase CLI 로그인을 확인해 주세요.')
  }
  if (action === 'diff') {
    const { changes } = JSON.parse(result.stdout)
    return changes.filter(c => c.class !== 'remote_only').map(c => c.path.join('.'))
  }
}

export async function promptLogin(input = process.stdin, display = process.stdout) {
  if (!input.isTTY) throw Error('설정은 PC의 터미널에서 실행해 주세요.')
  let hidden = false
  const output = new Writable({ write(chunk, _, done) {
    if (hidden) done()
    else display.write(chunk, done)
  } })
  const rl = createInterface({ input, output, terminal: true, historySize: 0 })
  rl.on('SIGINT', () => rl.close())
  try {
    const address = await rl.question('발신용 Gmail 주소: ')
    hidden = true
    display.write('Google 로그인 비밀번호는 사용하지 마세요.\n')
    display.write('LABA 앱 비밀번호 16자리 (화면에 표시되지 않음): ')
    const password = await rl.question('')
    display.write('\n')
    return gmailLogin(address, password)
  } finally {
    rl.close()
  }
}

async function main() {
  if (readFileSync(join(root, '.temp/project-ref'), 'utf8').trim() !== project)
    throw Error('연결된 Supabase 프로젝트가 LABA와 다릅니다.')
  console.log('LABA · Lab Assistant (' + project + ') 이메일 인증 설정')
  const preview = { user: 'preview@example.org', pass: 'preview-only' }
  config('validate', preview)
  const changes = config('diff', preview)
  if (changes.some(key => !key.startsWith('auth.email.') && key !== 'auth.rate_limit.email_sent'))
    throw Error('메일 이외의 설정 변경이 감지되어 중단했습니다.')
  if (process.argv.includes('--check')) {
    console.log('읽기 전용 검사 완료. 예시 주소 기준 변경 항목', changes)
    return
  }
  console.log('입력한 Gmail의 로그인이 확인되면 Supabase에 SMTP와 인증번호 서식을 저장합니다.')
  console.log('6자리 · 10분 유효 · 같은 주소는 1분 간격 · 전체 시간당 15통 · 취소는 Ctrl+C')
  const auth = await promptLogin()
  console.log('메일을 보내지 않고 Gmail 로그인을 확인합니다.')
  await verifyGmail(auth)
  console.log('Supabase에 Gmail SMTP와 가입·비밀번호 재설정 서식을 저장합니다.')
  config('push', auth)
  const pending = config('diff', { ...preview, user: auth.user })
  if (pending.length) throw Error('적용 후 차이가 남은 항목 ' + pending.join(', '))
  console.log('SMTP 설정을 저장했습니다. 실제 메일 도착은 LABA에서 별도로 확인하세요.')
}

if (import.meta.main) main().catch(error => {
  console.error(error.code === 'ENOENT' ? 'LABA의 Supabase 프로젝트 연결을 확인해 주세요.' : error.message)
  process.exitCode = 1
})
