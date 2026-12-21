import { spaceFor } from './accounts.ts'
import type { Directory, RegisteredRobot, Role, Space } from './accounts.ts'

export const canManageRobot = (role: Role) => role === '대표자' || role === '관리자'
export const robotLimits = { id: 64, name: 32, location: 48, model: 48 }

export type RobotAction =
  | { type: 'select'; id: string }
  | { type: 'add'; robot: RegisteredRobot }
  | { type: 'edit'; id: string; robot: RegisteredRobot }
  | { type: 'remove'; id: string }

export function currentRobot({ lab, member }: Space) {
  return lab.robots?.find(robot => robot.id === member.lastRobotId) ?? lab.robots?.[0]
}

function registration(draft: RegisteredRobot) {
  const id = draft.id.trim()
  const name = draft.name.trim()
  const location = draft.location.trim()
  const model = draft.model.trim()
  if (!id || /\s/.test(id) || id.length > robotLimits.id) throw new Error('기기 ID를 공백 없이 입력해 주세요.')
  if (!name || name.length > robotLimits.name) throw new Error('로봇 이름을 입력해 주세요.')
  if (location.length > robotLimits.location || model.length > robotLimits.model) {
    throw new Error('설치 위치와 모델명의 길이를 확인해 주세요.')
  }
  return { id, name, location, model }
}

export function saveRobot(data: Directory, labId: string, action: RobotAction) {
  const { lab, member } = spaceFor(data, labId)
  if (action.type !== 'select' && !canManageRobot(member.role)) {
    throw new Error('대표자와 관리자만 로봇 등록 정보를 변경할 수 있어요.')
  }
  const robots = lab.robots ?? []
  const index = action.type === 'add' ? -1 : robots.findIndex(r => r.id === action.id)
  if (action.type !== 'add' && index < 0) throw new Error('이 연구실에 등록된 로봇을 선택해 주세요.')
  if (action.type === 'select') {
    member.lastRobotId = action.id
    return
  }
  if (action.type === 'remove') {
    robots.splice(index, 1)
    for (const person of lab.members) {
      if (person.lastRobotId === action.id) delete person.lastRobotId
    }
    return
  }

  const robot = registration(action.robot)
  if (robots.some((other, i) => i !== index && other.id.toLowerCase() === robot.id.toLowerCase())) {
    throw new Error('이미 등록된 기기 ID예요. 다른 ID를 입력해 주세요.')
  }
  if (action.type === 'add') {
    lab.robots = [...robots, robot]
  } else {
    robots[index] = robot
    for (const person of lab.members) {
      if (person.lastRobotId === action.id) person.lastRobotId = robot.id
    }
  }
  member.lastRobotId = robot.id
}

export const volumes = ['작게', '보통', '크게'] as const
export type Mode = 'meeting' | 'assistant'
export type Preferences = { mode: Mode; volume: typeof volumes[number]; chime: boolean }
export type Change = { mode: Mode } | { volume: Preferences['volume'] } | { chime: boolean }

export const scenarios = {
  online: '연결됨',
  charging: '충전 중',
  off: '전원 꺼짐',
  lost: '연결 끊김',
  fail: '다음 변경 실패',
}
export type Scenario = keyof typeof scenarios
export type RobotState = {
  scenario: Scenario
  receivedAt: number
  settings: Preferences
  pending?: Change
  failed?: Change
}

export function isConnected(state: RobotState | null) {
  return !!state && state.scenario !== 'off' && state.scenario !== 'lost'
}

// Preview data is confined to the current view. It never enters a lab's storage.
export const previewDevice = {
  name: '고랩봇 01', label: 'GOLAB  /  R–01', id: 'GL–R01',
  model: 'GoLab Assistant', location: '공동연구실  ·  메인 랩', firmware: 'v1.4.2',
}

export function previewStatus(state: RobotState | null, scenario: Scenario, now: number): RobotState {
  return {
    scenario,
    receivedAt: scenario === 'lost' && state ? state.receivedAt : now,
    settings: state?.settings ?? { mode: 'assistant', volume: '보통', chime: true },
  }
}

export function requestChange(state: RobotState, change: Change): RobotState {
  if (!isConnected(state) || state.pending) return state
  return { ...state, pending: change, failed: undefined }
}

export function previewResponse(state: RobotState, now: number): RobotState {
  if (!state.pending || !isConnected(state)) return state
  if (state.scenario === 'fail') {
    return { ...state, scenario: 'online', pending: undefined, failed: state.pending }
  }
  return { ...state, receivedAt: now, settings: { ...state.settings, ...state.pending }, pending: undefined }
}

export function robotStatus(state: RobotState | null) {
  const connected = isConnected(state)
  return {
    connected,
    power: connected ? '켜짐' : state?.scenario === 'off' ? '꺼짐' : '확인 불가',
    charge: connected ? 82 : null,
    batteryLabel: !connected ? '현재 잔량 확인 불가' : state?.scenario === 'charging' ? '충전 중' : '배터리 사용 중',
    mode: connected ? state?.settings.mode : undefined,
  }
}
