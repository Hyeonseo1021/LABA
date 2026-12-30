import type { Project } from './data'
import { meetingTasks } from './meetingRecords.ts'
import type { MeetingRecord } from './meetingRecords'

export type HistoryFilters = {
  readonly study: string
  readonly query: string
  readonly from: string
  readonly to: string
  readonly stage: '' | MeetingRecord['stage']
}

export const initialHistoryFilters: HistoryFilters = { study: '', query: '', from: '', to: '', stage: '' }

type HistoryEntry = {
  readonly record: MeetingRecord
  readonly study: string
  readonly label: string
  readonly content: readonly string[]
  readonly searchable: string
}

function normalize(text: string) {
  return text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/g,
      (_, year: string | undefined, month: string, date: string) =>
        (year ?? '') + '-' + month.padStart(2, '0') + '-' + date.padStart(2, '0'))
    .replace(/(?<!\S)(\d)(월|일)(?=\s|$)/g, '0$1$2')
    .replace(/\b(\d{4})[./-]\s*(\d{1,2})(?:[./-]\s*(\d{1,2}))?\.?(?=\s|$)/g,
      (_, year: string, month: string, date?: string) => year + '-' + month.padStart(2, '0') + (date ? '-' + date.padStart(2, '0') : ''))
}

function dateTerms(day: string) {
  const [year, month, date] = day.split('-')
  return [day, day.replaceAll('-', ''), year + '년', month + '월', date + '일']
}

function entry(record: MeetingRecord, study: string, label: string): HistoryEntry {
  const { event, decision, notes } = record
  const content = [
    decision,
    ...meetingTasks(record).map(task => [task.title, task.assignee, task.due].filter(Boolean).join(' · ')),
    ...notes.map(note => note.author + ' · ' + note.body),
    event.memo ?? '',
  ].filter(value => value.trim())
  const searchable = [
    event.title, event.kind, label, event.research, event.time, ...dateTerms(event.day), ...content,
  ].map(value => normalize(value ?? '')).join(' ')
  return { record, study, label, content, searchable }
}

export function buildHistory(records: readonly MeetingRecord[], projects: readonly Project[]) {
  const names = new Map<string, string>()
  const aliases = new Map<string, string | null>()
  function register(id?: string, label?: string) {
    if (!id || !label) return
    if (!names.has(id)) names.set(id, label)
    // An ambiguous, pre-ID label must not attach a meeting to the wrong study.
    aliases.set(label, aliases.has(label) && aliases.get(label) !== id ? null : id)
  }
  for (const project of projects) {
    project.research.forEach((name, index) => {
      register(project.studyIds?.[index], project.year + '년 · ' + project.project + ' / ' + name)
    })
  }
  const ordered = [...records].sort((a, b) => b.event.day.localeCompare(a.event.day) ||
    b.event.time.localeCompare(a.event.time) || b.started - a.started)
  for (const { event } of ordered) register(event.studyId, event.research)
  const groups = new Map<string, { readonly key: string; readonly label: string; readonly count: number }>()
  const entries = ordered.map(record => {
    const { studyId, research } = record.event
    const id = studyId || (research && aliases.get(research))
    const key = id ? 'study:' + id : research ? 'legacy:' + research : 'none'
    const label = id ? names.get(id) ?? '이전 연구' : research || '연구 미지정'
    groups.set(key, { key, label, count: (groups.get(key)?.count ?? 0) + 1 })
    return entry(record, key, label)
  })
  return { entries, studies: [...groups.values()] }
}

function snippet(content: readonly string[], terms: readonly string[]) {
  const value = content.find(line => terms.some(term => normalize(line).includes(term))) ?? content[0]
  if (!value) return ''
  const text = value.replace(/\s+/g, ' ').trim()
  const lower = normalize(text)
  const match = terms.find(term => lower.includes(term))
  const start = match ? Math.max(0, lower.indexOf(match) - 20) : 0
  const end = start + 120
  return (start ? '…' : '') + text.slice(start, end) + (text.length > end ? '…' : '')
}

export function filterHistory(entries: readonly HistoryEntry[], filters: HistoryFilters) {
  const { study, stage, from, to } = filters
  const terms = normalize(filters.query).split(' ').filter(Boolean)
  return entries.filter(row => {
    const { event } = row.record
    return (!study || row.study === study) && (!stage || row.record.stage === stage) &&
      (!from || event.day >= from) && (!to || event.day <= to) &&
      terms.every(term => row.searchable.includes(term))
  }).map(row => ({ ...row, excerpt: snippet(row.content, terms) }))
}
