import { useEffect, useMemo } from 'react'
import type { Member } from './accounts'
import { progressList } from './dashboardStore'
import type { Project } from './data'
import { useList } from './useList'

type Props = { labId: string; member: Member; projects: Project[]; openArchive: () => void }

export default function ResearchTab({ labId, member, projects, openArchive }: Props) {
  const list = useMemo(() => progressList(labId), [labId])
  const progress = useList(list)
  const manager = member.role !== '구성원'
  const studies = projects.flatMap(project => project.research.map((name, index) => {
    const oldId = JSON.stringify([project.year, project.project, name])
    const id = project.studyIds?.[index] || oldId
    const saved = progress.items.find(item => item.id === id) ?? progress.items.find(item => item.id === oldId)
    return { id, oldId, name, label: project.year + '년 · ' + project.project, percent: saved?.percent ?? 0, due: saved?.due ?? '' }
  }))

  // 예전에 연구 이름으로 저장한 진행률을 고정 id로 옮긴다.
  useEffect(() => {
    const move = studies.find(study => study.id !== study.oldId && progress.items.some(row => row.id === study.oldId))
    if (!move) return
    const old = progress.items.find(row => row.id === move.oldId)!
    void (async () => {
      if (!progress.items.some(row => row.id === move.id) && !await progress.put({ ...old, id: move.id })) return
      await progress.remove(move.oldId)
    })()
  }, [projects, progress.items])

  if (progress.failed) return <p role="alert">저장된 목록을 읽을 수 없습니다.</p>
  if (!progress.ready) return <p role="status">불러오는 중…</p>
  return <>
    {!studies.length && <p>등록된 연구가 없습니다. 연구 아카이브의 ‘사업 추가’에서 연구를 등록할 수 있습니다.</p>}
    {studies.map(study => <form key={study.id} className="workspace-form" onSubmit={async e => {
      e.preventDefault()
      const fields = new FormData(e.currentTarget)
      const updated = { id: study.id, due: String(fields.get('due')), percent: Number(fields.get('percent')) }
      if (await progress.put(updated)) progress.report('진행률을 저장했습니다.')
    }}>
      <strong>{study.label} / {study.name}</strong>
      <div className="summary-line">
        <label className="field">진행률 (%)<input type="number" name="percent" min={0} max={100} required defaultValue={study.percent} readOnly={!manager}/></label>
        <label className="field">마감일<input name="due" type="date" defaultValue={study.due} readOnly={!manager}/></label>
        {manager && <button className="button">저장</button>}
      </div>
    </form>)}
    <button className="button dark" onClick={openArchive}>연구 아카이브 열기</button>
    {progress.message && <p role="status">{progress.message}</p>}
  </>
}
