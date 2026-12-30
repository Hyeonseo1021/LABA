import type { ArchiveItem, Meeting } from './data'
import type { Lab } from './accounts'
import { dayKey, eventsFor, monthCells } from './schedule.ts'
import type { PresentationProgress } from './seminarProgress'

export type ActionItem = { title: string; assignee: string; assigneeId?: string; due: string; done: boolean }
export type MeetingRecord = {
  id: string
  event: Meeting
  started: number
  stage: 'live' | 'review' | 'saved'
  paused: boolean
  notes: { author: string; body: string; elapsed: number }[]
  decision: string
  task?: ActionItem
  tasks?: readonly ActionItem[]
  reviewed?: boolean
  confirmed?: boolean
  deferred?: boolean
  draft?: Meeting
  presentation?: PresentationProgress
}

export function meetingTasks(record: Pick<MeetingRecord, 'task' | 'tasks'>): readonly ActionItem[] {
  return record.tasks ?? (record.task ? [record.task] : [])
}

export function relatedMeetings(current: MeetingRecord, records: readonly MeetingRecord[]) {
  const previous = records.find(r => r.id !== current.id && r.id === current.event.followUpFor)
  const next = records.filter(r => r.id !== current.id && r.event.followUpFor === current.id)
    .sort((a, b) => a.event.day.localeCompare(b.event.day) || a.started - b.started)[0]
  return { previous, next }
}

export const minutesKey = (labId: string) => 'laba.minutes.v1.' + labId
export const occurrenceId = (event: Meeting) => event.id + (event.repeat ? ':' + event.day : '')
export const asDate = (day: string) => new Date(day + 'T12:00:00')
export const dateText = (day: string) => asDate(day).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
export const when = (event: Meeting) => dateText(event.day) + ' (' + '일월화수목금토'.charAt(asDate(event.day).getDay()) + ') ' + event.time
export const participants = (event: Meeting, lab: Lab) =>
  lab.members.filter(person => person.userId === event.ownerId || event.guests?.includes(person.userId))
export const names = (event: Meeting, lab: Lab) => participants(event, lab).map(p => p.name).join(' · ') || '참여자 없음'

export function scheduledDays(month: Date, meetings: Meeting[], records: MeetingRecord[]) {
  const started = new Set(records.map(record => record.id))
  return monthCells(month).map(date => {
    if (!date) return null
    const day = dayKey(date)
    const events = eventsFor(meetings, date)
      .filter(event => event.kind !== '개인')
      .map(event => ({ ...event, day }))
      .filter(event => !started.has(occurrenceId(event)))
    return { date, day, events }
  })
}

export function startRecord(event: Meeting): MeetingRecord {
  return { id: occurrenceId(event), event, started: Date.now(), stage: 'live', paused: false, notes: [], decision: '' }
}

export function newDraft(record: MeetingRecord, userId: string) {
  const date = asDate(record.event.day)
  date.setDate(date.getDate() + 7)
  return {
    id: '', followUpFor: record.id, kind: record.event.kind, ownerId: userId,
    title: record.event.title + ' 후속 회의', day: dayKey(date), time: record.event.time,
    guests: [...new Set([record.event.ownerId, ...record.event.guests ?? []])].filter(id => id !== userId),
    place: record.event.place, online: record.event.online,
    ...(record.event.studyId && { studyId: record.event.studyId }),
    ...(record.event.research && { research: record.event.research }),
  }
}

export function isDuplicateFollowUp(events: readonly Meeting[], candidate: Meeting) {
  return !!candidate.followUpFor && events.some(event => event.followUpFor === candidate.followUpFor)
}

export function meetingMaterials(items: readonly ArchiveItem[], userId: string, scope: Pick<Meeting, 'studyId' | 'research'>) {
  return items.filter(item => {
    if (item.deletedAt || (scope.studyId && item.studyId !== scope.studyId)) return false
    if (!scope.studyId && scope.research && scope.research !== item.year + '년 · ' + item.project + ' / ' + item.research) return false
    return item.ownerId === userId || item.visibility === 'all' ||
      (item.visibility === 'participants' && item.participantIds?.includes(userId))
  })
}

export function filterMaterials(items: readonly ArchiveItem[], query: string, includeFileName = true) {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return items
  return items.filter(item =>
    [item.name, includeFileName ? item.fileName : undefined, item.project, item.category, item.research, item.description]
      .some(value => value?.toLowerCase().includes(keyword)))
}

export function references(items: readonly ArchiveItem[], userId: string, query: string) {
  const allowed = items.filter(item => !item.deletedAt && item.aiSearch &&
    (item.ownerId === userId || (item.visibility === 'all' && item.aiAudience === 'all') ||
      (item.visibility !== 'private' && item.aiAudience === 'participants' && item.participantIds?.includes(userId))))
  return filterMaterials(allowed, query, false)
}
