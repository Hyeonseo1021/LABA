import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js'
import type { AuthError } from '@supabase/supabase-js'
import { emptyDirectory, readDevice, toDirectory } from './accounts'
import type { Directory, InviteRole, Profile, ServerDirectory } from './accounts'

const server = import.meta.env.VITE_SUPABASE_URL ?? 'https://slqnftmsgetfkqemeujp.supabase.co'
// 앱에 넣어 배포해도 되는 공개 키. 자료 접근은 로그인 토큰과 DB의 열람 정책이 막는다.
const publishableKey = 'sb_publishable_n7iPL044yDBdwA-E_nAEiQ_n42FKxMY'
export const supabase = createClient(server, publishableKey, { auth: { storageKey: 'laba.session', detectSessionInUrl: false } })
const { auth } = supabase

const offline = '서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
const messages: Record<string, string> = {
  invalid_credentials: '이메일 또는 비밀번호를 확인해 주세요.',
  otp_expired: '인증번호가 틀렸거나 만료되었습니다. 다시 확인해 주세요.',
  over_email_send_rate_limit: '메일을 너무 자주 요청했습니다. 잠시 뒤 다시 시도해 주세요.',
  over_request_rate_limit: '요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.',
  email_address_not_authorized: '아직 이 주소로는 인증 메일을 보낼 수 없습니다. 연구실 관리자에게 문의해 주세요.',
  email_address_invalid: '이메일 주소를 확인해 주세요.',
  weak_password: '더 안전한 비밀번호를 8자 이상으로 입력해 주세요.',
  same_password: '지금 쓰는 비밀번호와 다른 비밀번호를 입력해 주세요.',
}

function check(error: AuthError | null) {
  if (!error) return
  throw new Error(isAuthRetryableFetchError(error) ? offline : messages[error.code ?? ''] ?? '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.')
}

/** 가입할 때는 새 계정을 만들고, 비밀번호를 재설정할 때는 이미 있는 계정에만 메일을 보낸다. */
export async function requestCode(email: string, create: boolean) {
  const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: create } })
  // 가입하지 않은 주소라는 사실을 알려 주지 않는다.
  if (!create && error?.code === 'otp_disabled') return
  check(error)
}

export async function confirmCode(email: string, token: string) {
  check((await auth.verifyOtp({ email, token, type: 'email' })).error)
}

/** 인증번호를 확인한 계정의 비밀번호를 정하고, 다른 기기의 로그인은 끊는다. */
export async function setPassword(password: string, name: string) {
  check((await auth.updateUser({ password, ...name && { data: { name } } })).error)
  check((await auth.signOut({ scope: 'others' })).error)
}

export async function login(email: string, password: string) {
  check((await auth.signInWithPassword({ email, password })).error)
}

export function onSignedOut(listener: () => void) {
  const { data } = auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') listener() })
  return () => data.subscription.unsubscribe()
}

/** 인터넷이 끊겨 있어도 이 PC에서는 로그아웃된다. */
export const logout = () => auth.signOut({ scope: 'local' })

async function api<T>(method: string, path: string, body?: object): Promise<T> {
  const { data: { session } } = await auth.getSession()
  let response: Response
  try {
    response = await fetch(server + '/functions/v1/api' + path, {
      method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
      headers: { authorization: 'Bearer ' + session?.access_token, apikey: publishableKey, 'content-type': 'application/json' },
    })
  } catch {
    throw new Error(offline)
  }
  if (response.status === 401) {
    await logout()
    throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.')
  }
  if (response.status === 204) return undefined as T
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.message ?? '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.')
  return result
}

export async function loadDirectory(): Promise<Directory> {
  const { data: { session }, error } = await auth.getSession()
  if (error && isAuthRetryableFetchError(error)) check(error)
  if (!session) return emptyDirectory()
  const { id, email = '', user_metadata: { name } } = session.user
  // 인증번호만 확인하고 가입을 끝내지 않은 계정은 처음부터 다시 진행한다.
  if (!name) {
    await logout()
    return emptyDirectory()
  }
  return toDirectory({ id, email, name }, await api<ServerDirectory>('GET', '/me'), readDevice())
}

export const createLab = async (name: string, institution: string) =>
  (await api<{ labId: string }>('POST', '/labs', { name, institution })).labId

export const saveProfile = (labId: string, { name, department, position }: Profile) =>
  api<void>('PUT', `/labs/${labId}/profile`, { name, department, position })

export const createInvite = async (labId: string, role: InviteRole) =>
  (await api<{ code: string }>('POST', `/labs/${labId}/invites`, { role: role === '관리자' ? 'admin' : 'member' })).code

export const acceptInvite = async (code: string) =>
  (await api<{ labId: string }>('POST', '/invites/accept', { code })).labId

// SDK의 단일 파일 전송과 같은 경로·인증을 사용하고 브라우저의 전송량과 중단을 노출한다.
export async function transferArchiveFile(key: string, file: File, signal: AbortSignal, progress: (fraction: number) => void) {
  const { data: { session } } = await auth.getSession()
  signal.throwIfAborted()
  if (!session || key.split('/')[1] !== session.user.id) throw Error('다시 로그인하세요.')
  return new Promise<void>((resolve,reject)=>{
    const request = new XMLHttpRequest()
    request.open('POST',server + '/storage/v1/object/archive/' + key)
    request.setRequestHeader('apikey',publishableKey)
    request.setRequestHeader('Authorization','Bearer '+session.access_token)
    request.setRequestHeader('x-upsert','false')
    request.timeout=300000
    const abort=()=>request.abort()
    signal.addEventListener('abort',abort,{once:true})
    request.onloadend=()=>signal.removeEventListener('abort',abort)
    request.upload.onprogress=e=>{if(e.lengthComputable && e.total) progress(Math.min(0.99,e.loaded/e.total))}
    const fail=()=>reject(Error('업로드하지 못했습니다. 연결과 파일 크기를 확인한 후 다시 시도하세요.'))
    request.onerror=fail
    request.ontimeout=fail
    request.onabort=()=>reject(Error('업로드를 중단했어요.'))
    request.onload=()=>{ if (request.status>=200 && request.status<300) resolve(); else fail() }
    const form=new FormData()
    form.append('cacheControl','0')
    form.append('',file)
    request.send(form)
  })
}
