export type SourceKind = 'upload' | 'nas' | 'link'
export type Visibility = 'participants' | 'all' | 'private'
export type ReviewStatus = 'none' | 'requested' | 'changes' | 'approved'

export interface FileVersion {
  version: number; size: number; mimeType: string; fileName: string
  changes?: string; createdAt: string; uploader: string
}

export interface Review {
  id: string; version: number; reviewerId: string; reviewer: string; note?: string; due?: string
  status: Exclude<ReviewStatus, 'none'> | 'cancelled'; response?: string; createdAt: string; answeredAt?: string
}

export interface ArchiveComment {
  id: string; author: string; body: string; createdAt: string; authorId?: string
  version?: number; parentId?: string; page?: number; resolved?: boolean
}

export interface ArchiveItem {
  id: string
  studyId?: string
  participantIds?: string[]
  storageKey?: string
  fileName?: string
  mimeType?: string
  purging?: boolean
  name: string
  source: SourceKind
  type: string
  size: number
  project: string
  research: string
  year: number
  category: string
  owner: string
  ownerId?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
  deletedBy?: string
  expiresAt?: string
  expired?: boolean
  visibility: Visibility
  aiSearch: boolean
  aiAudience: Visibility
  location?: string
  description?: string
  reviewStatus: ReviewStatus
  reviewer?: string
  reviewerId?: string
  reviewDue?: string
  reviewNote?: string
  comments: ArchiveComment[]
  versions?: FileVersion[]
  reviews?: Review[]
  version: number
}

export interface Project {
  year: number
  project: string
  research: string[]
  studyIds?: string[]
}

export type SeminarTalk = {
  readonly presenterId: string
  readonly materialIds: readonly string[]
}

export interface Meeting {
  id: string
  kind: '세미나' | '미팅' | '개인'
  title: string
  day: string
  time: string
  place: string
  ownerId: string
  endTime?: string
  repeat?: 'weekly' | 'monthly'
  online?: boolean
  guests?: string[]
  followUpFor?: string
  talks?: readonly SeminarTalk[]
  reminder?: number
  studyId?: string
  research?: string
  memo?: string
}

export const archiveKey = (labId: string) => 'laba.archive.v1.' + labId

export function readList<T>(key: string, storage: Pick<Storage, 'getItem'> = localStorage): T[] {
  const raw = storage.getItem(key)
  if (raw === null) return []
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('목록을 불러올 수 없습니다.')
  return parsed as T[]
}

// Only the bundled records used these seven IDs. User uploads always have a UUID.
export function withoutExamples(items: ArchiveItem[]) {
  return items.filter(item => item.ownerId || !/^demo-[1-7]$/.test(item.id))
}

export function buildTree(projects: Project[], items: ArchiveItem[]) {
  const branches = new Map<string, Project>()
  for (const entry of [...projects, ...items]) {
    const key = JSON.stringify([entry.year, entry.project])
    const branch = branches.get(key) ?? { year: entry.year, project: entry.project, research: [] as string[] }
    const names = typeof entry.research === 'string' ? [entry.research] : entry.research
    for (const name of names) if (!branch.research.includes(name)) branch.research.push(name)
    branches.set(key, branch)
  }
  return [...branches.values()].sort((a, b) => b.year - a.year)
}

export const formatSize = (size: number) => size >= 1_000_000_000 ? `${(size / 1_000_000_000).toFixed(1)}GB` : size >= 1_000_000 ? `${(size / 1_000_000).toFixed(1)}MB` : size >= 1000 ? `${Math.round(size / 1000)}KB` : size ? `${size}B` : '—'
export const formatDate = (value: string) => new Date(value).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\. /g, '.').replace(/\.$/, '')
export const visibilityLabel = (value: Visibility) => value === 'participants' ? '이 연구 참여자' : value === 'all' ? '전체 랩 구성원' : '나만'
