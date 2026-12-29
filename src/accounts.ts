export type Role = '대표자' | '관리자' | '구성원'
export type Profile = { name: string; department: string; position: string }
export type Member = Profile & { userId: string; role: Role; needsProfile: boolean; lastRobotId?: string }
export type RegisteredRobot = { id: string; name: string; location: string; model: string }
export type Lab = { id: string; name: string; institution: string; members: Member[]; robots?: RegisteredRobot[] }
export type Account = { id: string; email: string; name: string; lastLab?: string; chooseOnStart?: boolean }
export type InviteRole = Exclude<Role, '대표자'>
export type Directory = { accounts: Account[]; labs: Lab[]; session?: string }
export type Space = { lab: Lab; member: Member }

type ServerRole = 'owner' | 'admin' | 'member'
export type ServerDirectory = {
  labs: (Omit<Lab, 'members' | 'robots'> & { members: (Omit<Member, 'role' | 'lastRobotId'> & { role: ServerRole })[] })[]
}
// 서버에 올리지 않고 이 PC에만 두는 설정
export type Device = {
  users: Record<string, Pick<Account, 'lastLab' | 'chooseOnStart'>>
  labs: Record<string, { robots?: RegisteredRobot[]; lastRobot: Record<string, string> }>
}

const deviceKey = 'laba.device.v1'
const roles = { owner: '대표자', admin: '관리자', member: '구성원' } as const
export const normalizeEmail = (email: string) => email.trim().toLowerCase()
export const emptyDirectory = (): Directory => ({ accounts: [], labs: [] })

export function readDevice(storage: Pick<Storage, 'getItem'> = localStorage): Device {
  const stored = storage.getItem(deviceKey)
  return stored ? JSON.parse(stored) : { users: {}, labs: {} }
}

export function toDirectory(account: Account, server: ServerDirectory, device: Device): Directory {
  return {
    session: account.id,
    accounts: [{ ...account, ...device.users[account.id] }],
    labs: server.labs.map(lab => {
      const local = device.labs[lab.id]
      return {
        ...lab, robots: local?.robots,
        members: lab.members.map(m => ({ ...m, role: roles[m.role], lastRobotId: local?.lastRobot[m.userId] })),
      }
    }),
  }
}

// 이 PC를 쓰는 다른 계정과 지금 보이지 않는 연구실의 설정은 그대로 둔다.
export function saveDevice(data: Directory, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const device = readDevice(storage)
  for (const { id, lastLab, chooseOnStart } of data.accounts) device.users[id] = { lastLab, chooseOnStart }
  for (const { id, robots, members } of data.labs) {
    const lastRobot = Object.fromEntries(members.flatMap(m => m.lastRobotId ? [[m.userId, m.lastRobotId]] : []))
    device.labs[id] = { robots, lastRobot }
  }
  try {
    storage.setItem(deviceKey, JSON.stringify(device))
  } catch {
    throw new Error('저장 공간을 확인한 후 다시 시도해 주세요.')
  }
}

export function activeUser(data: Directory) {
  const user = data.accounts.find(a => a.id === data.session)
  if (!user) throw new Error('다시 로그인해 주세요.')
  return user
}

export function spacesFor(data: Directory): Space[] {
  return data.labs.flatMap(lab => {
    const member = lab.members.find(m => m.userId === data.session)
    return member ? [{ lab, member }] : []
  })
}

export function spaceFor(data: Directory, id: string) {
  const space = spacesFor(data).find(s => s.lab.id === id)
  if (!space) throw new Error('이 계정으로 참여한 연구실을 선택해 주세요.')
  return space
}

export function startScreen(data: Directory) {
  if (!data.session) return { page: 'signup' } as const
  const spaces = spacesFor(data)
  if (!spaces.length) return { page: 'first' } as const
  const user = activeUser(data)
  const current = spaces.length === 1 ? spaces[0] : !user.chooseOnStart && spaces.find(s => s.lab.id === user.lastLab)
  if (!current) return { page: 'select' } as const
  return { page: current.member.needsProfile ? 'profile' : 'archive', labId: current.lab.id } as const
}
