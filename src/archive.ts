import type { SupabaseClient } from '@supabase/supabase-js'
import { buildTree } from './data.ts'
import type { ArchiveItem, SourceKind, Visibility } from './data.ts'

export const fileLimit = 50 * 1024 * 1024
export type Destination = Pick<ArchiveItem, 'year' | 'project' | 'research' | 'studyId'>
export type Draft = Destination & {
  source: SourceKind; file: File | null; name: string; category: string; visibility: Visibility
  aiSearch: boolean; aiAudience: Visibility; location: string; description: string
}
export type FolderStatus = 'planned' | 'active' | 'done'
export type FolderFields = {
  id: string; leadId: string; participants: string[]; status: FolderStatus
  starts: string | null; ends: string | null; updatedAt: string
}
export type Folder = FolderFields & { project: string; year: number }
export type Study = Folder & { projectId: string; research: string }
export type FolderInput = Omit<FolderFields, 'updatedAt' | 'id'> & {
  id: string | null; title: string; year: number; projectId?: string
}
export type ArchiveMember = { userId: string; name: string }
type Row = Omit<ArchiveItem, 'project' | 'research' | 'year' | 'source' | 'type' | 'reviewStatus'> & {
  source: 'upload' | 'internal' | 'link'
}
type Snapshot = { folders?: Folder[]; studies: Study[]; members: ArchiveMember[]; items: Row[] }

export function eligibleReviewers(members: Snapshot['members'], item?: ArchiveItem | null) {
  if (!item || item.visibility === 'private' || item.source === 'nas') return []
  return members.filter(m => m.userId !== item.ownerId &&
    (item.visibility === 'all' || item.participantIds?.includes(m.userId)))
}

export function createArchive(client: Pick<SupabaseClient, 'rpc' | 'storage' | 'functions'>, labId: string, userId: string,
  local: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage) {
  const bucket = client.storage.from('archive')
  const nasKey = (item: string) => ['laba.nas.v1', labId, userId, item].join('.')

  async function rpc<T = void>(method: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await client.rpc('archive_' + method, { target_lab: labId, ...args })
      .abortSignal(AbortSignal.timeout(30000))
    if (error) {
      if (error.code === 'P0001') throw new Error(error.message)
      if (error.code === 'PGRST202') throw new Error('서버의 아카이브 업데이트가 필요합니다.')
      throw new Error('아카이브 요청에 실패했습니다. 연결과 연구실 권한을 확인한 뒤 다시 시도해 주세요.')
    }
    return data as T
  }

  async function load(labName: string) {
    const snapshot = await rpc<Snapshot | null>('workspace')
    if (!snapshot) throw new Error('연구실 소속을 확인한 뒤 다시 로그인하세요.')
    const { studies, members } = snapshot
    const byId = new Map(studies.map(s => [s.id, s]))
    const projects = buildTree([
      ...(snapshot.folders ?? []).map(f => ({ ...f, research: [] })),
      ...studies.map(s => ({ year: s.year, project: s.project, research: [s.research] })),
    ], [])
    // 서버 업데이트 전에도 기존 목록과 자료는 열 수 있다.
    const folders = snapshot.folders ?? projects.map(p => ({
      ...p, id: JSON.stringify([p.year, p.project]), starts: null, ends: null,
      status: 'active' as const, leadId: '', participants: [] as string[], updatedAt: '',
    }))
    const items = snapshot.items.map((row): ArchiveItem => {
      const study = row.studyId && byId.get(row.studyId)
      if (row.studyId && !study) throw new Error('자료의 소속 연구를 찾을 수 없습니다.')
      const source = row.source === 'internal' ? 'nas' : row.source
      let location = row.location
      if (source === 'nas' && row.ownerId === userId) {
        try { location = local.getItem(nasKey(row.id)) ?? undefined } catch { /* 로컬 경로가 없어도 목록 표시 */ }
      }
      return {
        ...row, source, location, reviewStatus: row.reviewerId
          ? row.reviews?.[0]?.status === 'approved' ? 'approved' : row.reviews?.[0]?.status === 'changes' ? 'changes' : 'requested'
          : 'none',
        project: study ? study.project : labName, research: study ? study.research : '공통 자료',
        year: study ? study.year : new Date(row.createdAt).getFullYear(),
        participantIds: study ? study.participants : [],
        type: source === 'nas' ? '폴더' : source === 'link' ? '링크' :
          row.fileName?.split('.').pop()?.toUpperCase() || '파일',
      }
    })
    return { projects, items, members, folders, studies: snapshot.folders ? studies : studies.map(s => ({
      ...s, projectId: JSON.stringify([s.year, s.project]), status: 'active' as const, updatedAt: '',
    })) }
  }

  async function save(draft: Draft, stagedId?: string) {
    const id = stagedId ?? crypto.randomUUID()
    const file = draft.source === 'upload' ? draft.file : null
    const nas = draft.source === 'nas'
    const searchable = !nas && draft.aiSearch
    const key = [labId, userId, id].join('/')
    if (draft.source === 'upload' && !file) throw new Error('파일을 선택하세요.')
    if (file) {
      if (file.size > fileLimit) throw new Error('50MB 이하 파일만 등록할 수 있습니다.')
      const { error } = stagedId ? { error: null } : await bucket.upload(key, file, { upsert: false, cacheControl: '0' })
      if (error) throw new Error('파일을 업로드하지 못했습니다. 연결과 파일 크기를 확인하세요.')
    }
    if (nas) local.setItem(nasKey(id), draft.location.trim())
    try {
      await rpc('add_item', {
        item: id, study: draft.studyId ?? null, title: draft.name.trim(), category_name: draft.category,
        kind: nas ? 'internal' : draft.source, address: draft.source === 'link' ? draft.location.trim() : null,
        details: nas ? null : draft.description.trim() || null, audience: draft.visibility, searchable,
        search_audience: searchable ? draft.aiAudience : 'private', original_name: file?.name ?? null,
      })
    } catch (error) {
      // 응답이 유실되어 이미 등록된 파일이면 Storage 정책이 삭제를 거절한다.
      if (file) {
        const result = await bucket.remove([key])
        if (result.error) throw new Error('저장 결과와 임시 파일 정리를 확인할 수 없습니다. 연구 아카이브를 다시 열어 주세요.')
      }
      if (nas) local.removeItem(nasKey(id))
      throw error
    }
  }

  async function revise(item: string, request: string, file: File, changes: string) {
    if (file.size > fileLimit) throw new Error('50MB 이하 파일만 등록할 수 있습니다.')
    const revision = crypto.randomUUID()
    const key = [labId,userId,item,revision].join('/')
    const { error } = await bucket.upload(key,file,{ upsert:false, cacheControl:'0' })
    if (error) throw new Error('수정본을 올리지 못했습니다.')
    try {
      await rpc('revise',{ item, request_id:request, revision, original_name:file.name, changes })
    } catch (failure) {
      const removed = await bucket.remove([key])
      if (removed.error) throw new Error('수정본 저장 결과를 확인할 수 없습니다. 아카이브를 다시 열어 주세요.')
      throw failure
    }
  }

  async function download(item: ArchiveItem) {
    if (item.source !== 'upload' || item.deletedAt || item.purging) throw new Error('원본 파일을 열 수 없습니다.')
    // 미리보기와 다운로드 모두 매 요청마다 서버에서 최신 권한을 검사한다.
    const { data, error } = await client.functions.invoke<Blob>('archive-download', {
      method: 'POST', body: { labId, itemId: item.id, version: item.version },
    })
    if (error || !(data instanceof Blob)) {
      throw new Error('원본 파일을 열 수 없습니다. 연결과 열람 권한을 확인하세요.')
    }
    if (data.size !== item.size) throw new Error('파일이 온전히 내려받아지지 않았습니다. 다시 시도하세요.')
    return data.slice(0, data.size, item.mimeType || 'application/octet-stream')
  }

  const changeTrash = (items: string[], operation: 'trash' | 'restore' | 'prepare' | 'expire' | 'finish') =>
    rpc<string[]>('trash', { items, operation })

  async function purge(items: string[], expired = false) {
    const keys = await changeTrash(items, expired ? 'expire' : 'prepare')
    for (let offset = 0; offset < keys.length; offset += 100) {
      const { error } = await bucket.remove(keys.slice(offset, offset + 100))
      if (error) throw new Error('일부 파일을 삭제하지 못했습니다. 휴지통 비우기를 다시 시도하세요.')
    }
    await changeTrash(items, 'finish')
    for (const id of items) {
      try { local.removeItem(nasKey(id)) } catch { /* 서버 삭제는 완료됨 */ }
    }
  }

  return {
    load, save, download, purge, revise,
    respond: (item: string, request: string, decision: 'changes' | 'approved', reason: string) =>
      rpc('respond', { item, request_id: request, decision, reason }),
    feedback: (item: string, version: number, message: string, page?: number, parent?: string, resolve?: string) =>
      rpc('feedback', { item, message, version_number: version, page_num: page ?? null, reply_to: parent ?? null, resolve_id: resolve ?? null }),
    move: (item: string, origin?: string, destination?: string) =>
      rpc('move', { item, origin:origin ?? null, destination:destination ?? null }),
    saveFolder(input: FolderInput) {
      const fields = {
        title: input.title, starts: input.starts, ends: input.ends, state: input.status,
        lead_id: input.leadId, participants: input.participants,
      }
      return input.projectId
        ? rpc<string>('save_study', { ...fields, project: input.projectId, study: input.id })
        : rpc<string>('save_project', { ...fields, project: input.id, project_year: input.year })
    },
    addStudy: (year: number, project: string, research: string, participants: string[]) =>
      rpc<string>('add_study', { project_year: year, project_name: project, study_name: research, participants }),
    comment: (item: string, message: string) => rpc('comment', { item, message }),
    review: (item: string, reviewer: string, due: string, note: string) =>
      rpc('review', { item, reviewer, due: due || null, note: note.trim() || null }),
    trash: (item: string) => changeTrash([item], 'trash'),
    restore: (items: string[]) => changeTrash(items, 'restore'),
  }
}
