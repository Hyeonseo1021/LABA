import { useState } from 'react'
import type { ArchiveItem } from './data'
import { MeetingDialog } from './MeetingUI'

export type ReferenceSearch = { readonly query: string; readonly results: boolean }

type Props = {
  readonly scope: string
  readonly all: readonly ArchiveItem[]
  readonly matches: readonly ArchiveItem[]
  readonly search: ReferenceSearch
  readonly change: (state: ReferenceSearch) => void
  readonly download: (item: ArchiveItem) => Promise<void>
}

export function MeetingReferences({ scope, all, matches, search, change, download }: Props) {
  const [selected, select] = useState<string>()
  const showResults = search.results && !!search.query.trim()
  const list = showResults ? matches : all
  const file = list.find(item => item.id === selected)
  const close = () => select(undefined)
  return <div className="meet-scroll meet-refs">
    <h2>연구 아카이브</h2><p>{scope}</p>
    <input type="search" aria-label="참고자료 검색" placeholder="자료명·원본 파일명·연구명·키워드"
      value={search.query} onChange={e => change({ query: e.target.value, results: !!e.target.value.trim() })}/>
    <div className="meet-ref-filter" role="group" aria-label="참고자료 보기">
      <button aria-pressed={!showResults} onClick={() => change({ ...search, results: false })}>
        전체 자료 <b>{all.length}</b>
      </button>
      <button disabled={!search.query.trim()} aria-pressed={showResults} onClick={() => change({ ...search, results: true })}>
        검색 결과 <b>{search.query.trim() ? matches.length : 0}</b>
      </button>
    </div>
    {list.map(item => <button className="meet-value" key={item.id} onClick={() => select(item.id)}>
      <span>{item.name}<small>{item.type} · {item.research || item.project}</small>
        {item.fileName && item.fileName !== item.name && <small>{item.fileName}</small>}
      </span>보기
    </button>)}
    {!list.length && <div className="meet-empty" role="status">
      <strong>{showResults ? '검색 결과가 없어요.' : '표시할 자료가 없어요.'}</strong>
      {showResults ? '다른 검색어를 입력하거나 전체 자료를 확인하세요.' : '열람 권한과 AI 검색 허용 설정을 확인하세요.'}
    </div>}
    {!!list.length && <small>열람과 AI 검색이 허용된 자료만 표시합니다.</small>}
    {file && <MeetingDialog title="연구 아카이브" hint={file.project} close={close} cancel="참고자료로 돌아가기"
      actions={<button className="mb primary" type="button" onClick={() => { close(); void download(file) }}>
        {file.source === 'upload' ? '다운로드' : file.source === 'nas' ? '경로 복사' : '링크 열기'}</button>}>
      <h3>{file.name}</h3><p>{file.type} · {file.research}</p>
      {file.fileName && <p>{file.fileName}</p>}{file.description && <p>{file.description}</p>}
    </MeetingDialog>}
  </div>
}
