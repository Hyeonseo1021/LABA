import type { Study } from './archive.ts'
import type { ArchiveItem, Meeting, Project } from './data.ts'
import { readList } from './data.ts'

export type Location =
  'recent' | 'all' | 'common' | 'trash' | `year:${number}` | `project:${string}` | `study:${string}`
export type Filters = { type: string; source: string; ai: string; category: string }
export const noFilters: Filters = { type: '', source: '', ai: '', category: '' }
export const studyLabel = (s: Study) => s.year + '년 · ' + s.project + ' / ' + s.research

export function linkedProjects(projects: Project[], studies: Study[]) {
  const index = new Map(studies.map((s) => [JSON.stringify([s.year, s.project, s.research]), s.id]))
  return projects.map((p) => ({
    ...p,
    studyIds: p.research.map((name) => index.get(JSON.stringify([p.year, p.project, name])) ?? ''),
  }))
}

export function linkMeetings(events: Meeting[], studies: Study[]) {
  let changed = false
  const result = events.map((event) => {
    if (!event.studyId && !event.research) return event
    const study = studies.find((s) => (event.studyId ? event.studyId === s.id : event.research === studyLabel(s)))
    if (!study || (event.studyId === study.id && event.research === studyLabel(study))) return event
    changed = true
    return { ...event, studyId: study.id, research: studyLabel(study) }
  })
  return changed ? result : events
}

export type History = { id: string; at: string }[]
export function recentHistory(key: string, itemId?: string): History {
  try {
    const old = readList<History[number]>(key).filter((row) => row.id && row.at)
    if (!itemId) return old
    const next = [{ id: itemId, at: new Date().toISOString() }, ...old.filter((row) => row.id !== itemId)].slice(0, 100)
    localStorage.setItem(key, JSON.stringify(next))
    return next
  } catch {
    return []
  }
}

export function filterItems(
  items: ArchiveItem[],
  scope: Location,
  studies: Study[],
  search: string,
  filters: Filters,
  names: boolean,
  history: History
) {
  const query = search.trim().toLocaleLowerCase()
  const opened = new Map(history.map((row, index) => [row.id, index]))
  const trash = scope === 'trash'
  const recent = scope === 'recent' && !query && !Object.values(filters).some(Boolean)
  const stamp = (i: ArchiveItem) => (trash ? i.deletedAt! : i.createdAt)
  const group = new Set(studies.filter((s) => scope === 'project:' + s.projectId).map((s) => s.id))
  return items
    .filter((item) => {
      if (trash !== !!item.deletedAt || (recent && !opened.has(item.id))) return false
      if (scope === 'common' && item.studyId) return false
      if (scope.startsWith('year:') && scope !== 'year:' + item.year) return false
      if (scope.startsWith('project:') && !group.has(item.studyId ?? '')) return false
      if (scope.startsWith('study:') && scope !== 'study:' + item.studyId) return false
      if (
        query &&
        ![item.name, item.fileName, item.project, item.research, item.category, item.description].some((label) =>
          label?.toLocaleLowerCase().includes(query)
        )
      )
        return false
      return (
        (!filters.type || item.type === filters.type) &&
        (!filters.source || item.source === filters.source) &&
        (!filters.ai || item.aiSearch === (filters.ai === 'yes')) &&
        (!filters.category || item.category === filters.category)
      )
    })
    .sort((a, b) =>
      names
        ? a.name.localeCompare(b.name, 'ko')
        : recent
          ? opened.get(a.id)! - opened.get(b.id)!
          : stamp(b).localeCompare(stamp(a))
    )
}
