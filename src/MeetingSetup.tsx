import { useState } from 'react'
import type { Lab } from './accounts'
import type { ArchiveItem, Meeting, Project, SeminarTalk } from './data'
import { meetingMaterials } from './meetingRecords'
import { SeminarPlan } from './SeminarPlan'

export type MeetingResources = {
  readonly projects: readonly Project[]
  readonly items: readonly ArchiveItem[]
}

type SetupProps = {
  readonly initial?: Meeting
  readonly lab: Lab
  readonly userId: string
  readonly guests: readonly string[]
  readonly kind: Meeting['kind']
  readonly projects: readonly Project[]
  readonly items?: readonly ArchiveItem[]
  readonly schedule?: boolean
}

export function useMeetingSetup({ initial, lab, userId, guests, kind, projects, items, schedule }: SetupProps) {
  const [selection, select] = useState<Pick<Meeting, 'studyId' | 'research'>>({
    studyId: initial?.studyId, research: initial?.research,
  })
  const [talks, setTalks] = useState<readonly SeminarTalk[]>(initial?.talks ?? [])
  const studies = projects.flatMap(project => project.research.map((name, i) => {
    const research = project.year + '년 · ' + project.project + ' / ' + name
    const studyId = project.studyIds?.[i] || undefined
    return { value: studyId ?? research, studyId, research }
  }))
  const choice = selection.studyId || selection.research || ''
  const selected = studies.find(study => study.value === choice)
  const scope = { studyId: selection.studyId, research: selected?.research ?? selection.research }
  const presenters = lab.members.filter(p => p.userId === userId || guests.includes(p.userId))
  const plan = kind === '세미나' ? talks.filter(talk => presenters.some(p => p.userId === talk.presenterId)) : []
  const fields = { ...scope, talks: plan.length ? plan : undefined }
  const controls = <>
    <label className={schedule ? 'field' : undefined}>{items ? '관련 사업·연구 (선택)' : '관련 연구'}
      <select name="research" value={choice} onChange={e => {
        const study = studies.find(option => option.value === e.target.value)
        select({ studyId: study?.studyId, research: study?.research })
      }}>
        <option value="">선택 안 함</option>
        {studies.map(({ value, research }) => <option key={value} value={value}>{research}</option>)}
        {choice && !selected && <option value={choice}>{selection.research || '기존 연구'}</option>}
      </select>
    </label>
    {items && kind === '세미나' && <SeminarPlan presenters={presenters} talks={plan} onChange={setTalks}
      materials={meetingMaterials(items, userId, scope)}/>}
  </>
  return { fields, controls }
}
