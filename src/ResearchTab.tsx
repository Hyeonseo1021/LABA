import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import type { Lab, Member } from './accounts'
import { Dialog } from './AccountUI'
import { progressList } from './dashboardStore'
import type { Progress } from './dashboardStore'
import type { Project } from './data'
import { statIcons } from './MonthStats'
import { dday, periodPercent, researchSummary, sortStudies, statuses, statusOf, types } from './research'
import type { Sort, Status } from './research'
import { useList } from './useList'
import './research.css'

type Props = { lab: Lab; member: Member; projects: Project[]; today: string; openArchive: () => void }

export default function ResearchTab({ lab, member, projects, today, openArchive }: Props) {
  const list = useMemo(() => progressList(lab.id), [lab.id])
  const progress = useList(list)
  const [filter, setFilter] = useState<Status | '전체'>('전체')
  const [sort, setSort] = useState<Sort>('due')
  const [menu, setMenu] = useState<string>()
  const [editing, setEditing] = useState<string>()
  const manager = member.role !== '구성원'
  const studies = projects.flatMap(project => project.research.map((name, index) => {
    const oldId = JSON.stringify([project.year, project.project, name])
    const id = project.studyIds?.[index] || oldId
    const row = progress.items.find(item => item.id === id) ?? progress.items.find(item => item.id === oldId)
    return { id, oldId, name, label: project.year + '년 · ' + project.project, row }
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

  if (progress.failed) return <p className="home-status card" role="alert">저장된 목록을 읽을 수 없습니다.</p>
  if (!progress.ready) return <p className="home-status card" role="status">불러오는 중…</p>

  const summary = researchSummary(studies, today)
  const shown = sortStudies(studies.filter(study => filter === '전체' || statusOf(study.row, today) === filter), sort)
  const updated = progress.items.flatMap(row => row.updatedAt ?? []).sort().at(-1)
  const opened = studies.find(study => study.id === editing)
  const person = (id?: string) => lab.members.find(item => item.userId === id)?.name
  const dueText = summary.dueThisMonth.slice(0, 3).map(due => Number(due.slice(5, 7)) + '월 ' + Number(due.slice(8)) + '일').join(' · ')

  const cards = [
    { title: '진행중 연구', icon: 'list', value: summary.active, unit: '건', note: '총 ' + studies.length + '개 연구' },
    { title: '이번 달 마감', icon: 'clock', value: summary.dueThisMonth.length, unit: '건', note: dueText || '이번 달 마감 없음' },
    { title: '평균 진행률', icon: 'columns', value: summary.average ?? '–', unit: '%', note: '기술 진척도 기준' },
    { title: '지연', icon: 'alert', value: summary.delayed, unit: '건', note: summary.delayed ? '일정 조정이 필요해요' : '지연된 연구가 없어요' },
  ] as const

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!manager || !opened) return
    const fields = new FormData(event.currentTarget)
    const field = (name: string) => String(fields.get(name) ?? '')
    const start = field('start'), due = field('due')
    if (start && due && start > due) return progress.report('마감일은 시작일보다 빠를 수 없습니다.')
    const next: Progress = {
      id: opened.id, percent: Number(field('percent')), due, start: start || undefined,
      budget: field('budget') === '' ? undefined : Number(field('budget')),
      status: field('status') as Status, type: (field('type') || undefined) as Progress['type'],
      ownerId: field('ownerId') || undefined, updatedAt: new Date().toISOString(),
    }
    if (await progress.put(next)) setEditing(undefined)
  }
  function open(id: string) {
    setMenu(undefined)
    progress.report('')
    setEditing(id)
  }
  const meter = (label: string, value: number | undefined) => <span className="research-meter">
    <small>{label}</small>
    <b>{value === undefined ? '–' : value + '%'}</b>
    <span><span style={{ width: (value ?? 0) + '%' }}/></span>
  </span>

  return <div className="research-page">
    <h1>진행중인 연구</h1>
    <div className="stat-grid">
      {cards.map(card => <div className="stat-card card" key={card.title}>
        <span className="stat-icon" data-icon={card.icon} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">{statIcons[card.icon]}</svg>
        </span>
        <div>
          <span>{card.title}</span>
          <p><strong>{card.value}</strong><small>{card.unit}</small>
            <span className="stat-change" data-warn={card.icon === 'alert' && summary.delayed > 0}>{card.note}</span></p>
        </div>
      </div>)}
    </div>

    <div className="research-tools">
      {(['전체', ...statuses] as const).map(value => <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
        {value} {value === '전체' ? studies.length : studies.filter(study => statusOf(study.row, today) === value).length}
      </button>)}
      {updated && <small>최근 업데이트 {new Date(updated).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</small>}
      <select aria-label="정렬" value={sort} onChange={e => setSort(e.target.value as Sort)}>
        <option value="due">마감순</option>
        <option value="progress">진행률순</option>
      </select>
    </div>

    {!studies.length ? <div className="research-empty card">
      <p>등록된 연구가 없습니다. 연구 아카이브의 ‘사업 추가’에서 연구를 등록할 수 있습니다.</p>
      <button className="button dark" onClick={openArchive}>연구 아카이브 열기</button>
    </div> : !shown.length ? <p className="research-empty card">조건에 맞는 연구가 없습니다.</p> : <ul className="research-grid">
      {shown.map(({ id, name, label, row }) => {
        const status = statusOf(row, today)
        return <li className="research-card card" key={id}>
          <button className="research-open" aria-label={name + (manager ? ' 지표 수정' : ' 지표 보기')} onClick={() => open(id)}/>
          <span className="research-type" data-type={row?.type}>{row?.type ?? '유형 미정'}</span>
          <div className="research-menu" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(undefined) }}
            onKeyDown={e => { if (e.key === 'Escape') setMenu(undefined) }}>
            <button aria-label={name + ' 메뉴'} aria-expanded={menu === id} onClick={() => setMenu(menu === id ? undefined : id)}>⋯</button>
            {menu === id && <div>
              <button onClick={() => open(id)}>{manager ? '지표 수정' : '지표 보기'}</button>
              <button onClick={openArchive}>연구 아카이브 열기</button>
            </div>}
          </div>
          <h2 title={label + ' / ' + name}>{name}</h2>
          <p className="research-owner">책임자 {person(row?.ownerId)
            ? <><i>{person(row?.ownerId)!.slice(0, 1)}</i><span>{person(row?.ownerId)}</span></> : <span>미지정</span>}</p>
          <div className="research-meters">
            {meter('기간', periodPercent(row?.start, row?.due ?? '', today))}
            {meter('예산', row?.budget)}
            {meter('기술', row?.percent)}
          </div>
          <footer>
            <span className="research-status" data-status={status}>{status}</span>
            <b data-late={status === '지연'}>{dday(row?.due ?? '', today) || '마감일 없음'}</b>
          </footer>
        </li>
      })}
    </ul>}
    {!editing && progress.message && <p role="alert">{progress.message}</p>}

    {opened && <Dialog title={manager ? '연구 지표 수정' : '연구 지표'} close={() => setEditing(undefined)}>
      <form className="research-editor" onSubmit={save}>
        <p><strong>{opened.name}</strong><small>{opened.label}</small></p>
        <fieldset disabled={!manager}>
          <label className="field">유형<select name="type" defaultValue={opened.row?.type ?? ''}>
            <option value="">선택 안 함</option>{types.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label className="field">책임자<select name="ownerId" defaultValue={person(opened.row?.ownerId) ? opened.row?.ownerId : ''}>
            <option value="">미지정</option>{lab.members.map(item => <option key={item.userId} value={item.userId}>{item.name}</option>)}
          </select></label>
          <label className="field">상태<select name="status" defaultValue={opened.row?.status ?? '진행중'}>
            {statuses.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label className="field">시작일<input type="date" name="start" min="1900-01-01" max="9999-12-31" defaultValue={opened.row?.start}/></label>
          <label className="field">마감일<input type="date" name="due" min="1900-01-01" max="9999-12-31" defaultValue={opened.row?.due}/></label>
          <label className="field">예산 집행률 (%)<input type="number" name="budget" min={0} max={100} defaultValue={opened.row?.budget}/></label>
          <label className="field">기술 진척도 (%)<input type="number" name="percent" min={0} max={100} required defaultValue={opened.row?.percent ?? 0}/></label>
        </fieldset>
        <small>기간 진행률은 시작일과 마감일로 자동 계산합니다. 마감이 지난 ‘진행중’ 연구는 ‘지연’으로 표시됩니다.</small>
        {!manager && <small>대표자와 관리자만 수정할 수 있습니다.</small>}
        {progress.message && <p role="alert">{progress.message}</p>}
        <footer>
          <button type="button" className="button" onClick={() => setEditing(undefined)}>{manager ? '취소' : '닫기'}</button>
          {manager && <button className="button dark">저장</button>}
        </footer>
      </form>
    </Dialog>}
  </div>
}
