// 0.2.10까지 이 PC에만 저장하던 계정과 연구실. 앱은 더 이상 쓰지 않으며, 기존 자료를 서버로 가져올 때 읽는다.
import { archiveKey, readList, withoutExamples } from './data.ts'
import type { ArchiveItem } from './data.ts'
import type { Account, Lab as CurrentLab, RegisteredRobot, Role } from './accounts.ts'

type Lab = CurrentLab & { sample?: boolean; retiredSample?: boolean }
type Invite = { id: string; labId: string; role: Exclude<Role, '대표자'>; expires: number; email?: string; code?: string }
type Directory = {
  accounts: (Account & { salt: string; verifier: string })[]; labs: Lab[]; invites: Invite[]; session?: string
}

const key = 'laba.directory.v1'
const emptyDirectory = (): Directory => ({ accounts: [], labs: [], invites: [] })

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

function persist(data: Directory) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
  } catch {
    throw new Error('저장 공간을 확인한 후 다시 시도해 주세요.')
  }
}
