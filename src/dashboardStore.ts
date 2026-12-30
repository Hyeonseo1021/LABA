// 대시보드의 공지·댓글·To-Do·진행률·멤버 프로필을 저장하고 불러오는 곳은 여기 한 곳이다.
// 지금은 이 PC(localStorage)에 저장한다. Supabase로 바꿀 때는 이 파일의 openList만 바꾸면 된다.
import { readList } from './data.ts'

// id, title, body, author, read 외의 항목은 예전에 저장한 공지에는 없다.
export type Notice = {
  id: string; title: string; body: string; author: string; read: string[]
  authorId?: string; createdAt?: string; updatedAt?: string; editor?: string
  urgent?: boolean; category?: '행정' | '연구'; pinned?: boolean; draft?: boolean
  eventDay?: string; eventTime?: string; eventEnd?: string; eventPlace?: string
  meetingIds?: string[] // 이 공지로 캘린더에 추가한 일정
  attachments?: string[] // 파일 이름만. 파일 저장은 Supabase를 정한 뒤에 한다.
}
// priority와 time은 예전에 저장한 할 일에는 없다.
export type Task = {
  id: string; day: string; title: string; done: boolean
  priority?: '높음' | '보통' | '낮음'; time?: string
}
export type Comment = { id: string; noticeId: string; authorId: string; author: string; body: string; createdAt: string }
// percent는 기술 진척도다. 예전 기록의 진행률이 그대로 이어진다. 나머지 새 항목은 예전 기록에는 없다.
export type Progress = {
  id: string; percent: number; due: string
  start?: string; budget?: number // 예산 집행률(%)
  status?: '진행중' | '검토중' | '지연'; type?: '국책' | '산학' | '개인'
  ownerId?: string; updatedAt?: string
}

// 계정 정보(이름·직위·소속)는 accounts.ts의 Member에 있고, 여기에는 그 밖의 항목만 userId(id)별로 둔다.
// 주소·계좌번호·생년월일·서명은 화면에서만 가린다. 저장 내용은 암호화하지 않는다.
export type MemberProfile = {
  id: string; englishName?: string; studentNo?: string; email?: string; phone?: string
  researcherNo?: string; birth?: string; address?: string; account?: string; fields?: string[]
  signature?: { image: string; at: string } // image는 data: 주소. 이 PC에만 저장한다.
}

// 서버로 바꿔도 화면 코드가 그대로이도록 처음부터 Promise(나중에 도착하는 값)를 돌려준다.
export type List<T> = {
  load: () => Promise<T[]>
  put: (item: T, at?: number) => Promise<T[]> // 같은 id가 있으면 고치고, 없으면 추가한다(at: 넣을 위치).
  remove: (id: string) => Promise<T[]>
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

function openList<T extends { id: string }>(key: string, add: 'first' | 'last', storage?: Store): List<T> {
  const target = () => storage ?? localStorage
  // 읽기에 실패하면 여기서 멈추므로, 깨진 저장 내용을 덮어쓰지 않는다.
  const load = async () => readList<T>(key, target())
  async function write(next: T[]) {
    target().setItem(key, JSON.stringify(next))
    return next
  }
  return {
    load,
    async put(item, at) {
      const items = await load()
      if (items.some(old => old.id === item.id)) return write(items.map(old => old.id === item.id ? item : old))
      const next = [...items]
      next.splice(at ?? (add === 'first' ? 0 : items.length), 0, item)
      return write(next)
    },
    async remove(id) {
      return write((await load()).filter(old => old.id !== id))
    },
  }
}

export const noticeList = (labId: string, storage?: Store) =>
  openList<Notice>('laba.notices.v1.' + labId, 'first', storage)
export const commentList = (labId: string, storage?: Store) =>
  openList<Comment>('laba.comments.v1.' + labId, 'last', storage)
export const taskList = (labId: string, userId: string, storage?: Store) =>
  openList<Task>('laba.tasks.v1.' + labId + '.' + userId, 'last', storage)
export const memberList = (labId: string, storage?: Store) =>
  openList<MemberProfile>('laba.members.v1.' + labId, 'last', storage)
export const progressList = (labId: string, storage?: Store) =>
  openList<Progress>('laba.progress.v1.' + labId, 'last', storage)
