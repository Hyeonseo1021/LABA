import { useMemo } from 'react'
import Icon from './Icons'
import type { Project } from './data'
import type { MeetingRecord } from './meetingRecords'
import { buildHistory, filterHistory, initialHistoryFilters } from './historyFilters'
import type { HistoryFilters } from './historyFilters'
import './meetingHistory.css'

type Props = {
  readonly records: readonly MeetingRecord[]
  readonly projects: readonly Project[]
  readonly filters: HistoryFilters
  readonly onFilter: (next: HistoryFilters) => void
  readonly open: (id: string) => void
  readonly back: () => void
}

const status = { live: '진행 중', review: '마무리 중', saved: '저장 완료' } as const

export function MeetingHistory({ records, projects, filters, onFilter, open, back }: Props) {
  const history = useMemo(() => buildHistory(records, projects), [records, projects])
  const rows = useMemo(() => filterHistory(history.entries, filters), [history, filters])
  const groups = [{ key: '', label: '전체 연구', count: records.length }, ...history.studies]
  const { query, from, to, stage, study } = filters
  const invalid = !!(from && to && from > to)
  const change = (values: Partial<HistoryFilters>) => onFilter({ ...filters, ...values })

  return <>
    <header className="meet-bar">
      <h1>지난 회의록</h1>
      <button className="mb plain" onClick={back}><Icon name="arrowLeft" size={15}/>회의 일정으로</button>
    </header>
    <div className="meeting-history-browser">
      <nav className="meet-card history-studies" aria-label="연구별 보기">
        <h2>연구별 보기</h2>
        <div className="meet-scroll">
          {groups.map(({ key, label, count }) => <button key={key} aria-pressed={study === key}
            onClick={() => change({ study: key })} title={label}>
            <span>{label}</span><b>{count}</b>
          </button>)}
        </div>
      </nav>
      <section className="meet-card history-results">
        <div className="history-filters">
          <label className="history-query">
            <Icon name="search" size={17}/>
            <input type="search" placeholder="제목, 날짜, 내용, 담당자 검색" aria-label="회의록 검색"
              value={query} onChange={e => change({ query: e.target.value })}/>
          </label>
          <select aria-label="회의 상태" value={stage} onChange={e => {
            const value = e.target.value
            if (value === '' || value === 'live' || value === 'review' || value === 'saved') change({ stage: value })
          }}>
            <option value="">모든 상태</option>
            {Object.entries(status).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <div className="history-dates">
            <input type="date" aria-label="시작일" title="시작일" value={from} aria-invalid={invalid}
              onChange={e => change({ from: e.target.value })}/>
            <span aria-hidden="true">–</span>
            <input type="date" aria-label="종료일" title="종료일" value={to} aria-invalid={invalid}
              onChange={e => change({ to: e.target.value })}/>
          </div>
          <button className="mb plain" disabled={!(study || query || stage || from || to)}
            onClick={() => onFilter(initialHistoryFilters)}>
            <Icon name="refresh" size={14}/>필터 초기화
          </button>
        </div>
        {invalid ? <p role="alert">종료일을 시작일과 같거나 이후로 선택하세요.</p> :
          <div className="history-count">
            <strong role="status">회의록 {rows.length}건</strong>
            <span>최근 회의순</span>
          </div>}
        <div className="meet-scroll history-entries">
          {rows.map(({ record, label, excerpt }) => <button key={record.id} aria-label={record.event.title + ' 열기'}
            aria-describedby={'history-' + record.id} onClick={() => open(record.id)}>
            <span className="history-summary" id={'history-' + record.id}>
              <span className="history-meta">
                <time dateTime={record.event.day + 'T' + record.event.time}>{record.event.day} · {record.event.time}</time>
                <span>{record.event.kind}</span><b>{status[record.stage]}</b>
              </span>
              <strong>{record.event.title}</strong>
              <span className="history-label">{label}</span>
              {excerpt && <span className="history-excerpt">{excerpt}</span>}
            </span>
            <Icon name="chevronRight"/>
          </button>)}
          {!invalid && !rows.length && <div className="meet-empty">
            <strong>{records.length ? '검색 결과가 없어요.' : '아직 회의록이 없어요.'}</strong>
            <p>{records.length ? '검색어나 필터를 바꿔 보세요.' : '회의를 시작하면 기록이 여기에 표시됩니다.'}</p>
          </div>}
        </div>
      </section>
    </div>
  </>
}
