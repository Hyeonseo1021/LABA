// Local desktop preview. No network identity provider or mail service is connected.
import { archiveKey, readList, withoutExamples } from './data.ts'
import type { ArchiveItem } from './data.ts'

export type Role = '대표자' | '관리자' | '구성원'
export type Profile = { name: string; department: string; position: string }
export type Member = Profile & { userId: string; role: Role; needsProfile: boolean; lastRobotId?: string }
export type RegisteredRobot = { id: string; name: string; location: string; model: string }
export type Lab = {
  id: string; name: string; institution: string; members: Member[]
  robots?: RegisteredRobot[]; sample?: boolean; retiredSample?: boolean
}
export type Account = {
  id: string; email: string; name: string; salt: string; verifier: string
  lastLab?: string; chooseOnStart?: boolean
}
export type Invite = {
  id: string; labId: string; role: Exclude<Role, '대표자'>; expires: number
  email?: string; code?: string
}
export type Directory = { accounts: Account[]; labs: Lab[]; invites: Invite[]; session?: string }
export type Space = { lab: Lab; member: Member }

const key = 'laba.directory.v1'
export const normalizeEmail = (email: string) => email.trim().toLowerCase()
export const emptyDirectory = (): Directory => ({ accounts: [], labs: [], invites: [] })

export function readDirectory(): Directory {
  const stored = localStorage.getItem(key)
  if (!stored) return emptyDirectory()
  const data: Directory = JSON.parse(stored)
  if (![data.accounts, data.labs, data.invites].every(Array.isArray)) throw new Error('계정 정보를 읽을 수 없습니다.')
  const upgraded = migrateRobots(data)
  if (retireExamples(data, localStorage) || upgraded) persist(data)
  return data
}

// Versions through 0.2.9 stored a single registration directly on the lab.
export function migrateRobots(data: Directory) {
  let changed = false
  for (const lab of data.labs as (Lab & { robot?: RegisteredRobot })[]) {
    if (lab.robots !== undefined && !Array.isArray(lab.robots)) throw new Error('로봇 목록을 읽을 수 없습니다.')
    if (!lab.robot) continue
    const robots = lab.robots ?? []
    if (!robots.some(r => r.id.toLowerCase() === lab.robot!.id.toLowerCase())) robots.push(lab.robot)
    lab.robots = robots
    delete lab.robot
    changed = true
  }
  return changed
}

// The old sample button created two adjacent labs and marked only the first one.
// Keep memberships in storage and leave any lab with user activity accessible.
export function retireExamples(data: Directory, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  let changed = false
  for (const [index, lab] of data.labs.entries()) {
    if (!lab.sample) continue
    const second = data.labs[index + 1]
    const owner = lab.members[0]?.userId
    const account = data.accounts.find(a => a.id === owner)
    const pair = account && lab.name === 'GoLab' && second?.name === 'SSLab'
      && lab.institution === '순천대학교' && second.institution === lab.institution
      && second.members[0]?.userId === owner
    for (const space of pair ? [lab, second] : [lab]) {
      const key = archiveKey(space.id)
      const stored = readList<ArchiveItem>(key, storage)
      const records = withoutExamples(stored)
      if (records.length !== stored.length) storage.setItem(key, JSON.stringify(records))
      const member = space.members[0]
      if (pair && !records.length && !space.robots?.length && space.members.length === 1 && member.role === '대표자'
        && member.name === account.name && !member.position && !member.department
        && !data.invites.some(invite => invite.labId === space.id)) {
        space.retiredSample = true
        if (account.lastLab === space.id) delete account.lastLab
      }
    }
    delete lab.sample
    changed = true
  }
  return changed
}

export function persist(data: Directory) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
  } catch {
    throw new Error('저장 공간을 확인한 후 다시 시도해 주세요.')
  }
}

function randomString(length: number, alphabet: string) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), x => alphabet[x % alphabet.length]).join('')
}

export const verificationNumber = () => randomString(6, '0123456789')

async function passwordVerifier(password: string, salt: string) {
  const utf8 = new TextEncoder()
  const secret = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: utf8.encode(salt), iterations: 600000,
  }, secret, 256)
  return btoa(String.fromCharCode(...new Uint8Array(bits)))
}

export async function register(data: Directory, address: string, name: string, password: string) {
  const email = normalizeEmail(address)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('이메일 주소를 확인해 주세요.')
  if (data.accounts.some(user => user.email === email)) throw new Error('이미 등록된 이메일입니다. 로그인해 주세요.')
  if (!name.trim()) throw new Error('이름을 입력해 주세요.')
  if (password.length < 8) throw new Error('비밀번호를 8자 이상 입력해 주세요.')
  const salt = crypto.randomUUID()
  const account = { id: crypto.randomUUID(), name: name.trim(), email, salt, verifier: await passwordVerifier(password, salt) }
  data.accounts.push(account)
  data.session = account.id
}

export async function login(data: Directory, address: string, password: string) {
  const account = data.accounts.find(a => a.email === normalizeEmail(address))
  if (!account || await passwordVerifier(password, account.salt) !== account.verifier) {
    throw new Error('이메일 또는 비밀번호를 확인해 주세요.')
  }
  data.session = account.id
}

export function activeUser(data: Directory) {
  const user = data.accounts.find(a => a.id === data.session)
  if (!user) throw new Error('다시 로그인해 주세요.')
  return user
}

export function spacesFor(data: Directory): Space[] {
  if (!data.session) return []
  return data.labs.flatMap(lab => {
    const member = lab.members.find(m => m.userId === data.session)
    return member && !lab.retiredSample ? [{ lab, member }] : []
  })
}

export function spaceFor(data: Directory, id: string) {
  const space = spacesFor(data).find(s => s.lab.id === id)
  if (!space) throw new Error('이 계정으로 참여한 연구실을 선택해 주세요.')
  return space
}

export function pendingInvitation(data: Directory) {
  const user = activeUser(data)
  return data.invites.find(i => i.email === user.email && i.expires > Date.now()
    && data.labs.some(lab => lab.id === i.labId && !lab.members.some(m => m.userId === user.id)))
}

export function startScreen(data: Directory) {
  if (!data.accounts.some(a => a.id === data.session)) return { page: 'signup' } as const
  if (pendingInvitation(data)) return { page: 'accept' } as const
  const spaces = spacesFor(data)
  if (!spaces.length) return { page: 'first' } as const
  const user = activeUser(data)
  const current = spaces.length === 1 ? spaces[0] : !user.chooseOnStart && spaces.find(s => s.lab.id === user.lastLab)
  if (!current) return { page: 'select' } as const
  return { page: current.member.needsProfile ? 'profile' : 'archive', labId: current.lab.id } as const
}

function addMember(lab: Lab, user: Account, role: Role) {
  if (lab.members.some(m => m.userId === user.id)) throw new Error('이미 참여 중인 연구실입니다.')
  lab.members.push({ userId: user.id, name: user.name, department: '', position: '', role, needsProfile: role !== '대표자' })
  user.lastLab = lab.id
}

export function createLab(data: Directory, name: string, institution: string) {
  if (!name.trim() || !institution.trim()) throw new Error('연구실 이름과 소속 기관을 입력해 주세요.')
  const user = activeUser(data)
  const lab: Lab = { id: crypto.randomUUID(), name: name.trim(), institution: institution.trim(), members: [] }
  addMember(lab, user, '대표자')
  data.labs.push(lab)
  return lab.id
}

export function saveProfile(data: Directory, labId: string, profile: Profile) {
  if (!profile.name.trim()) throw new Error('표시 이름을 입력해 주세요.')
  const { member } = spaceFor(data, labId)
  member.name = profile.name.trim()
  member.department = profile.department.trim()
  member.position = profile.position.trim()
  member.needsProfile = false
}

export function issueInvite(data: Directory, labId: string, role: Invite['role'], address?: string) {
  const { member, lab } = spaceFor(data, labId)
  if (member.role === '구성원' || (role === '관리자' && member.role !== '대표자')) {
    throw new Error('이 권한으로 구성원을 초대할 수 없습니다.')
  }
  const now = Date.now()
  const invite: Invite = { id: crypto.randomUUID(), labId, role, expires: now + 7 * 86400000 }
  if (address !== undefined) {
    const email = normalizeEmail(address)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('초대할 이메일을 확인해 주세요.')
    const existing = data.accounts.find(a => a.email === email)
    if (existing && lab.members.some(m => m.userId === existing.id)) throw new Error('이미 참여 중인 구성원입니다.')
    invite.email = email
  } else {
    do {
      invite.code = randomString(8, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')
    } while (data.invites.some(i => i.code === invite.code))
  }
  data.invites = data.invites.filter(i => i.expires > now && !(i.labId === labId && i.email === invite.email))
  data.invites.push(invite)
  return invite
}

export function acceptInvite(data: Directory, token: { code: string } | { emailId: string }) {
  const user = activeUser(data)
  const invite = 'code' in token
    ? data.invites.find(i => i.code === token.code.replace(/[\s-]/g, '').toUpperCase())
    : data.invites.find(i => i.id === token.emailId && i.email === user.email)
  const lab = data.labs.find(l => l.id === invite?.labId)
  if (!invite || !lab || invite.expires <= Date.now()) throw new Error('유효한 초대를 찾을 수 없습니다. 새 초대를 요청해 주세요.')
  addMember(lab, user, invite.role)
  data.invites = data.invites.filter(i => i.id !== invite.id && !(i.labId === lab.id && i.email === user.email))
  return lab.id
}
