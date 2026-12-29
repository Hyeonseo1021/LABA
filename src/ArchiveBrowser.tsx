import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { formatDate, formatSize } from './data'
import type { ArchiveItem } from './data'
import { filterItems, noFilters } from './archiveNavigation'
import type { History, Location, Filters } from './archiveNavigation'
import { FolderEditor, statusLabels } from './ArchiveFolders'
import type { EditFolder } from './ArchiveFolders'
import type { Folder, Study } from './archive'
import type { useArchive } from './useArchive'
import Icon from './Icons'
import { Dialog } from './AccountUI'
import folderIcon from './assets/archive/Folder.svg'
import checkIcon from './assets/archive/Check.svg'
import infoIcon from './assets/archive/Info.svg'
import moveIcon from './assets/archive/FolderInput.svg'
import listIcon from './assets/archive/List.svg'

type Props = {
  archive: ReturnType<typeof useArchive>
  me: string
  admin: boolean
  history: History
  scope: Location
  navigate: (scope: Location) => void
  upload: () => void
  open: (item: ArchiveItem) => void
  download: (item: ArchiveItem) => void
  remove: (id: string) => void
  restore: (ids: string[]) => void
  purge: () => void
  notify: (text: string) => void
}

const storage = { upload: '업로드', nas: 'NAS', link: '외부 연결' }
const filterNames = { type: '파일 유형', source: '보관 위치', ai: 'AI 검색', category: '자료 분류' }
const period = (row: Folder) => [row.starts, row.ends].map((d) => d?.replaceAll('-', '.') || '—').join(' ~ ')
const byName = (a: string, b: string) => a.localeCompare(b, 'ko')
const recentTime = (value: string) =>
  formatDate(value) === formatDate(new Date().toISOString())
    ? new Date(value).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
    : formatDate(value)

function Pages({ page, pages, change }: { page: number; pages: number; change: (n: number) => void }) {
  const first = Math.max(1, Math.min(page - 2, pages - 4))
  return (
    <div className="pagination">
      <button disabled={page === 1} onClick={() => change(page - 1)}>
        <Icon name="chevronLeft" size={14} />
        이전
      </button>
      {Array.from({ length: Math.min(5, pages) }, (_, i) => first + i).map((n) => (
        <button key={n} aria-current={page === n ? 'page' : undefined} onClick={() => change(n)}>
          {n}
        </button>
      ))}
      <button disabled={page === pages} onClick={() => change(page + 1)}>
        다음
        <Icon name="chevronRight" size={14} />
      </button>
    </div>
  )
}

export function ArchiveBrowser({
  archive,
  scope,
  me,
  admin,
  history,
  navigate,
  upload,
  open,
  download,
  remove,
  restore,
  purge,
  notify,
}: Props) {
  const { folders, studies, members, items } = archive.data
  const { saving, mutate, service } = archive
  const [moveItem, setMoveItem] = useState<string>()
  const [target, chooseTarget] = useState('')
  const [dragging, drag] = useState('')
  const [over, hover] = useState('')
  const [moveError, moveFail] = useState('')
  const [undo, setUndo] = useState<{ id: string; name: string; from?: string; to: string }>()
  const moving = items.find((i) => i.id === moveItem && !i.deletedAt)
  const allowedTargets = studies.filter((s) => s.participants.includes(me) && s.id !== moving?.studyId)
  function beginMove(item: ArchiveItem, destination = '') {
    setMoveItem(item.id)
    chooseTarget(destination)
    moveFail('')
  }
  function canMove(item: ArchiveItem) {
    return (
      !trash &&
      item.source === 'upload' &&
      item.ownerId === me &&
      item.reviewStatus !== 'requested' &&
      (!item.studyId || item.participantIds?.includes(me))
    )
  }
  function moveFile() {
    if (!moving || !target) return
    void mutate(
      () => service.move(moving.id, moving.studyId, target),
      () => {
        setMoveItem(undefined)
        setUndo({ id: moving.id, name: moving.name, from: moving.studyId, to: target })
        go(`study:${target}`)
      },
      moveFail
    )
  }
  function undoMove() {
    if (!undo) return
    void mutate(
      () => service.move(undo.id, undo.to, undo.from),
      () => {
        go(undo.from ? `study:${undo.from}` : 'common')
        setUndo(undefined)
        notify('원래 위치로 되돌렸어요.')
      },
      (message) => {
        setUndo(undefined)
        notify(message)
      }
    )
  }
  const [edit, setEdit] = useState<EditFolder>()
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(noFilters)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [names, setNames] = useState(false)
  const [offset, setOffset] = useState(0)
  const [size, setSize] = useState(1)
  const [menu, setMenu] = useState('')
  const [selection, setSelection] = useState<string[]>([])
  const [folds, setFolds] = useState<string[]>([])
  const table = useRef<HTMLDivElement>(null)
  const searchBox = useRef<HTMLInputElement>(null)
  const study = studies.find((s) => scope === `study:${s.id}`)
  const project = folders.find((p) => scope === `project:${p.id}` || study?.projectId === p.id)
  const year = project?.year ?? (scope.startsWith('year:') ? Number(scope.slice(5)) : undefined)
  const years = [...new Set(folders.map((p) => p.year))].sort((a, b) => b - a)
  const chosenYear = year ?? new Date().getFullYear()
  const trash = scope === 'trash'
  const applied = (Object.keys(filters) as (keyof Filters)[]).filter((k) => filters[k])
  const filtered = !!search.trim() || applied.length > 0
  const recent = scope === 'recent' && !filtered
  const showProjects = !!year && !project && !filtered
  const showStudies = !!project && !study && !filtered
  const foldersShown = showProjects || showStudies
  const active = items.filter((i) => !i.deletedAt)
  const deleted = items.filter((i) => i.deletedAt)
  const selected = selection.filter((id) => deleted.some((i) => i.id === id && !i.purging && !i.expired))
  const visible = filterItems(items, scope, studies, search, filters, names, history)
  const branches: (Folder | Study)[] = showProjects
    ? folders
        .filter((p) => p.year === year)
        .sort((a, b) => (names ? byName(a.project, b.project) : (a.starts || '9999').localeCompare(b.starts || '9999')))
    : studies.filter((s) => s.projectId === project?.id).sort((a, b) => byName(a.research, b.research))
  const total = foldersShown ? branches.length : visible.length
  const pages = Math.max(1, Math.ceil(total / size))
  const page = Math.min(pages, Math.floor(offset / size) + 1)
  const slice = <T,>(rows: T[]) => rows.slice((page - 1) * size, page * size)
  const shown = slice(visible)
  const selectable = shown.filter((i) => !i.purging && !i.expired).map((i) => i.id)
  const memberName = (id?: string) => members.find((m) => m.userId === id)?.name ?? '—'
  const count = (id: string) => active.filter((i) => i.studyId === id).length
  const title = trash
    ? '휴지통'
    : recent
      ? '최근 열어본 자료'
      : (study?.research ?? project?.project ?? (year ? year + '년' : scope === 'common' ? '공통 자료' : '전체 자료'))
  const canManage = admin || project?.leadId === me
  const mayAdd = !study || study.participants.includes(me)
  const clear = () => {
    setMenu('')
    setOffset(0)
  }
  function go(next: Location) {
    navigate(next)
    setSearch('')
    setFilters(noFilters)
    setFiltersOpen(false)
    setSelection([])
    setNames(false)
    clear()
    const parent = folders.find(
      (p) => next === `project:${p.id}` || studies.some((s) => next === `study:${s.id}` && s.projectId === p.id)
    )
    setFolds((old) =>
      old.filter((id) => id !== next && id !== `year:${parent?.year}` && id !== `project:${parent?.id}`)
    )
  }
  const setFilter = (k: keyof Filters, value: string) => {
    setFilters({ ...filters, [k]: value })
    clear()
  }
  const resetFilters = () => {
    setFilters(noFilters)
    setFiltersOpen(false)
    clear()
  }
  function toggle(id: string) {
    setFolds(folds.includes(id) ? folds.filter((key) => key !== id) : [...folds, id])
  }
  const manage = (row: Folder | Study) =>
    setEdit({ parent: 'research' in row ? project : undefined, current: row, year: row.year })
  const addProject = (
    <button className="button dark" onClick={() => setEdit({ year: chosenYear })}>
      <Icon name="plus" size={16} />
      사업 추가
    </button>
  )
  const addStudy = (
    <button
      className="button dark"
      disabled={!project || (!canManage && !project.participants.includes(me))}
      onClick={() => setEdit({ year: chosenYear, parent: project })}
    >
      <Icon name="plus" size={16} />
      연구 추가
    </button>
  )
  const stored = trash ? deleted : active
  const choices: Record<keyof Filters, string[]> = {
    type: [...new Set(stored.map((i) => i.type))],
    source: Object.keys(storage),
    ai: ['yes', 'no'],
    category: [...new Set(stored.map((i) => i.category))],
  }
  const filterLabel = (key: keyof Filters, value: string) => {
    if (key === 'source') return storage[value as keyof typeof storage] || value
    if (key === 'ai') return value === 'yes' ? '허용' : '제외'
    return value
  }
  useLayoutEffect(() => {
    const area = table.current
    if (!area || !total) return
    const measure = () => {
      const row = area.querySelector<HTMLTableRowElement>('tbody tr')
      const head = area.querySelector('thead')
      if (!row || !head || !row.offsetHeight) return
      setSize(Math.max(1, Math.floor((area.clientHeight - head.offsetHeight - 1) / row.getBoundingClientRect().height)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    return () => observer.disconnect()
  }, [total, scope, foldersShown])
  const fold = (id: Location, name: string) => (
    <div className="tree-branch">
      <button
        aria-label={name + (folds.includes(id) ? ' 펼치기' : ' 접기')}
        aria-expanded={!folds.includes(id)}
        onClick={() => toggle(id)}
      >
        <Icon name={folds.includes(id) ? 'chevronRight' : 'chevronDown'} size={15} />
      </button>
      <button className={scope === id ? 'active' : ''} title={name} onClick={() => go(id)}>
        {name}
      </button>
    </div>
  )
  function more(id: string, label: string, buttons: ReactNode) {
    return (
      <td className="row-actions" onClick={(e) => e.stopPropagation()}>
        <button
          className="icon-button"
          aria-label={label + ' 동작'}
          aria-expanded={menu === id}
          onClick={() => setMenu(menu === id ? '' : id)}
        >
          <Icon name="more" />
        </button>
        {menu === id && (
          <div className="row-menu card" onClick={() => setMenu('')}>
            {buttons}
          </div>
        )}
      </td>
    )
  }
  function branchRow(row: Folder | Study) {
    const sub = 'research' in row
    const label = sub ? row.research : row.project
    const enter = () => go(sub ? `study:${row.id}` : `project:${row.id}`)
    return (
      <tr key={row.id} className="clickable" onClick={enter}>
        <td title={label}>
          <button className="row-title">{label}</button>
        </td>
        <td>
          {sub
            ? memberName(row.leadId) +
              (row.participants.length > 1 ? ' 외 ' + (row.participants.length - 1) + '명' : '')
            : studies.filter((s) => s.projectId === row.id).length + '개 · ' + row.participants.length + '명'}
        </td>
        {sub && <td>{count(row.id)}</td>}
        <td className="period">{period(row)}</td>
        <td>
          <span className="badge">{statusLabels[row.status]}</span>
        </td>
        <td>{row.updatedAt ? formatDate(row.updatedAt) : '—'}</td>
        {more(
          row.id,
          label,
          <>
            <button onClick={enter}>열기</button>
            {(admin || row.leadId === me || (sub && canManage)) && (
              <button onClick={() => manage(row)}>{sub ? '연구' : '사업'} 관리</button>
            )}
          </>
        )}
      </tr>
    )
  }
  function itemRow(item: ArchiveItem) {
    const owner = me === item.ownerId
    return (
      <tr
        key={item.id}
        draggable={!!canMove(item)}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', item.name)
          e.dataTransfer.effectAllowed = 'move'
          drag(item.id)
        }}
        onDragEnd={() => {
          drag('')
          hover('')
        }}
        className={trash ? '' : 'clickable'}
        onClick={() => !trash && open(item)}
      >
        <td>
          {trash && (
            <input
              type="checkbox"
              disabled={item.purging || item.expired}
              aria-label={item.name + ' 선택'}
              checked={selected.includes(item.id)}
              onChange={(e) =>
                setSelection(e.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))
              }
            />
          )}
          {trash ? (
            <strong title={item.name}>{item.name}</strong>
          ) : (
            <button className="row-title" title={item.name}>
              {item.name}
            </button>
          )}
          <small>
            {item.type} · {storage[item.source]} /{' '}
            {trash ? item.research + ' · ' + item.category : recent ? item.project : item.category}
          </small>
        </td>
        <td>
          {trash ? (item.deletedBy ? memberName(item.deletedBy) : item.owner) : recent ? item.research : item.owner}
        </td>
        <td>{formatDate(item.deletedAt ?? item.createdAt)}</td>
        <td>
          {trash ? (
            <span className="badge">
              {item.purging
                ? '삭제 중'
                : item.expired
                  ? '만료'
                  : item.expiresAt
                    ? 'D-' + Math.max(1, Math.ceil((Date.parse(item.expiresAt) - Date.now()) / 86400000))
                    : '복구 가능'}
            </span>
          ) : (
            <span className={'badge' + (item.aiSearch ? '' : ' muted-badge')}>
              {item.aiSearch ? '검색 허용' : '검색 제외'}
            </span>
          )}
        </td>
        <td>{recent ? recentTime(history.find((h) => h.id === item.id)!.at) : formatSize(item.size)}</td>
        {more(
          item.id,
          item.name,
          trash ? (
            <button disabled={saving || item.purging || item.expired} onClick={() => restore([item.id])}>
              복구
            </button>
          ) : (
            <>
              <button onClick={() => open(item)}>자료 보기</button>
              <button onClick={() => download(item)}>
                {item.source === 'upload' ? '다운로드' : item.source === 'nas' ? '경로 복사' : '링크 열기'}
              </button>
              {canMove(item) && <button onClick={() => beginMove(item)}>자료 이동</button>}
              {owner && (
                <button className="danger-text" onClick={() => remove(item.id)}>
                  휴지통으로 이동
                </button>
              )}
            </>
          )
        )}
      </tr>
    )
  }
  return (
    <>
      <div className="archive-controls">
        <div className="breadcrumb">
          <Icon name="folder" size={16} />
          {year ? (
            <>
              <button className="text-button" onClick={() => go(`year:${year}`)}>
                {year}년
              </button>
              {project && (
                <>
                  <Icon name="chevronRight" size={13} />
                  <button className="text-button" onClick={() => go(`project:${project.id}`)}>
                    {project.project}
                  </button>
                </>
              )}
              {study && (
                <>
                  <Icon name="chevronRight" size={13} />
                  <span>{study.research}</span>
                </>
              )}
            </>
          ) : (
            <span>{recent ? '전체 연도' : title}</span>
          )}
        </div>
        <div className="compact-tree">
          <select aria-label="아카이브 탐색" value={scope} onChange={(e) => go(e.target.value as Location)}>
            <option value="recent">최근 열어본 자료</option>
            <option value="all">전체 자료</option>
            <option value="common">공통 자료</option>
            {years.map((y) => (
              <option key={y} value={`year:${y}`}>
                {y}년
              </option>
            ))}
            {folders.map((p) => (
              <optgroup key={p.id} label={p.year + '년 · ' + p.project}>
                <option value={`project:${p.id}`}>{p.project}</option>
                {studies
                  .filter((s) => s.projectId === p.id)
                  .map((s) => (
                    <option key={s.id} value={`study:${s.id}`}>
                      {s.research}
                    </option>
                  ))}
              </optgroup>
            ))}
            <option value="trash">휴지통 {deleted.length}</option>
          </select>
        </div>
        <div className="archive-top-actions">
          {trash ? (
            <>
              <button className="button dark" disabled={saving || !selected.length} onClick={() => restore(selected)}>
                선택 항목 복구
              </button>
              <button className="button" disabled={saving || !deleted.length} onClick={purge}>
                휴지통 비우기
              </button>
            </>
          ) : project && !study ? (
            <>
              {addStudy}
              {canManage && (
                <button className="button" onClick={() => manage(project)}>
                  사업 관리
                </button>
              )}
            </>
          ) : (
            <>
              {!study && scope !== 'common' && addProject}
              <button
                className="button dark"
                disabled={!mayAdd || saving}
                onClick={upload}
                title={mayAdd ? '' : '연구 참여자만 등록할 수 있습니다.'}
              >
                <Icon name="plus" size={16} />새 자료 추가
              </button>
              {study && (canManage || study.leadId === me) && (
                <button className="button" onClick={() => manage(study)}>
                  연구 관리
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <div className="toolbar">
        {!trash && (
          <select
            aria-label="연도 선택"
            value={year ?? ''}
            onChange={(e) => go(e.target.value ? `year:${Number(e.target.value)}` : 'all')}
          >
            <option value="">전체 연도</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
        )}
        <div className="search-field">
          <Icon name="search" size={18} />
          <input
            ref={searchBox}
            aria-label="자료 검색"
            value={search}
            placeholder={trash ? '휴지통에서 파일명 검색' : '선택한 위치에서 파일명·연구명·키워드 검색'}
            onChange={(e) => {
              setSearch(e.target.value)
              clear()
            }}
          />
          {search && (
            <button
              aria-label="검색어 지우기"
              onClick={() => {
                setSearch('')
                clear()
              }}
            >
              <Icon name="close" size={15} />
            </button>
          )}
        </div>
        <div className="filter-wrap">
          <button className="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            <Icon name="filter" size={16} />
            {applied.length ? '필터 변경' : '필터'}
          </button>
          {filtersOpen && (
            <div className="filter-popover card">
              {(Object.keys(choices) as (keyof Filters)[]).map((k) => (
                <label key={k}>
                  {filterNames[k]}
                  <select aria-label={filterNames[k]} value={filters[k]} onChange={(e) => setFilter(k, e.target.value)}>
                    <option value="">전체</option>
                    {choices[k].map((v) => (
                      <option key={v} value={v}>
                        {filterLabel(k, v)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button className="button" onClick={resetFilters}>
                필터 초기화
              </button>
              <button className="button dark" onClick={() => setFiltersOpen(false)}>
                적용
              </button>
            </div>
          )}
        </div>
        <button className="button" onClick={() => go(trash ? 'trash' : 'all')}>
          전체 초기화
        </button>
      </div>
      {!!applied.length && (
        <div className="filter-chips">
          {applied.map((k) => (
            <button key={k} onClick={() => setFilter(k, '')}>
              {filterNames[k]} · {filterLabel(k, filters[k])} ×
            </button>
          ))}
        </div>
      )}
      {trash && (
        <div className="notice-bar">
          <Icon name="info" size={17} />
          {deleted.some((i) => i.purging)
            ? '삭제 중인 자료가 남아 있습니다. 휴지통 비우기를 다시 실행하세요.'
            : '새로 삭제한 자료는 30일간 보관합니다. 남은 기간이 끝나면 복구할 수 없습니다.'}
        </div>
      )}
      <div
        className="archive-layout"
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest('.row-actions')) setMenu('')
          setFiltersOpen(false)
        }}
      >
        <aside className="tree-panel card">
          <div className="panel-title">
            <strong>아카이브 탐색</strong>
            <Icon name="folder" size={17} />
          </div>
          <div className="tree-scroll">
            <button className={'tree-all ' + (recent ? 'active' : '')} onClick={() => go('recent')}>
              <Icon name="clock" size={15} />
              최근 열어본 자료
            </button>
            {years.map((y) => (
              <div key={y} className="tree-year">
                {fold(`year:${y}`, y + '년')}
                {!folds.includes(`year:${y}`) &&
                  folders
                    .filter((p) => p.year === y)
                    .map((p) => (
                      <div className="tree-project" key={p.id}>
                        {fold(`project:${p.id}`, p.project)}
                        {!folds.includes(`project:${p.id}`) &&
                          studies
                            .filter((s) => s.projectId === p.id)
                            .map((s) => (
                              <button
                                className={'tree-research ' + (study?.id === s.id ? 'active' : '')}
                                key={s.id}
                                data-drop={over === s.id}
                                onDragOver={(e) => {
                                  if (
                                    dragging &&
                                    s.participants.includes(me) &&
                                    active.some((i) => i.id === dragging && i.studyId !== s.id)
                                  ) {
                                    e.preventDefault()
                                    e.dataTransfer.dropEffect = 'move'
                                    hover(s.id)
                                  }
                                }}
                                onDragLeave={() => hover('')}
                                onDrop={(e) => {
                                  e.preventDefault()
                                  const doc = active.find((i) => i.id === dragging)
                                  if (doc && canMove(doc) && s.id !== doc.studyId && s.participants.includes(me))
                                    beginMove(doc, s.id)
                                  hover('')
                                  drag('')
                                }}
                                onClick={() => go(`study:${s.id}`)}
                              >
                                <span>{s.research}</span>
                                <small>{count(s.id)}</small>
                              </button>
                            ))}
                      </div>
                    ))}
              </div>
            ))}
            <button className={'tree-all ' + (scope === 'all' ? 'active' : '')} onClick={() => go('all')}>
              전체 자료 <small>{active.length}</small>
            </button>
            <button className={'tree-all ' + (scope === 'common' ? 'active' : '')} onClick={() => go('common')}>
              공통 자료 <small>{active.filter((i) => !i.studyId).length}</small>
            </button>
            {!trash &&
              choices.category.map((c) => (
                <button className="tree-category" key={c} onClick={() => setFilter('category', c)}>
                  {c}
                </button>
              ))}
          </div>
          <button className={'trash-link ' + (trash ? 'active' : '')} onClick={() => go('trash')}>
            <Icon name="trash" size={16} />
            휴지통<small>{deleted.length}</small>
          </button>
        </aside>
        <section className="list-panel card">
          <div className="list-heading">
            <div>
              <h1>{title}</h1>
              {trash ? (
                <p>
                  보관 중 {deleted.length}개 · 총 {formatSize(deleted.reduce((n, i) => n + i.size, 0))}
                </p>
              ) : (
                !foldersShown &&
                !recent && (
                  <p>
                    {filtered ? '검색 결과' : '전체'} {total}개 · 업로드{' '}
                    {visible.filter((i) => i.source === 'upload').length} · 외부 연결{' '}
                    {visible.filter((i) => i.source === 'link').length} · NAS{' '}
                    {visible.filter((i) => i.source === 'nas').length}
                  </p>
                )
              )}
            </div>
            <div className="heading-actions">
              {study && <span className="badge">{statusLabels[study.status]}</span>}
              {!showStudies && (
                <>
                  <img src={listIcon} alt="" />
                  <select
                    aria-label="정렬 기준"
                    value={names ? 'name' : ''}
                    onChange={(e) => {
                      setNames(!!e.target.value)
                      clear()
                    }}
                  >
                    <option value="">
                      {showProjects
                        ? '사업 시작 순'
                        : recent
                          ? '최근 열람한 순'
                          : trash
                            ? '최근 삭제한 순'
                            : '최근 등록한 순'}
                    </option>
                    <option value="name">이름순</option>
                  </select>
                </>
              )}
              {showStudies && <small>이름순</small>}
            </div>
          </div>
          {total > 0 ? (
            <>
              <div className="table-wrap" ref={table}>
                <table className={foldersShown ? 'folder-table' : 'archive-files'}>
                  <thead>
                    {foldersShown ? (
                      <tr>
                        <th>{showProjects ? '사업명' : '연구명'}</th>
                        <th>{showProjects ? '연구 · 멤버' : '담당자 · 참여 인원'}</th>
                        {showStudies && <th>자료 수</th>}
                        <th className="period">{showProjects ? '사업' : '연구'} 기간</th>
                        <th>진행 상태</th>
                        <th>최근 수정일</th>
                        <th aria-label="동작" />
                      </tr>
                    ) : (
                      <tr>
                        <th>
                          {trash && (
                            <input
                              type="checkbox"
                              aria-label="현재 페이지 전체 선택"
                              checked={!!selectable.length && selectable.every((id) => selected.includes(id))}
                              onChange={(e) =>
                                setSelection(
                                  e.target.checked
                                    ? [...new Set([...selected, ...selectable])]
                                    : selected.filter((id) => !selectable.includes(id))
                                )
                              }
                            />
                          )}
                          {trash ? '파일명 / 원래 위치' : '파일명 / 분류 · 보관 위치'}
                        </th>
                        <th>{trash ? '삭제한 사람' : recent ? '소속 연구' : '등록자'}</th>
                        <th>{trash ? '삭제일' : '등록일'}</th>
                        <th>{trash ? '남은 기간' : 'AI 검색'}</th>
                        <th>{recent ? '최근 열람' : '파일 크기'}</th>
                        <th aria-label="동작" />
                      </tr>
                    )}
                  </thead>
                  <tbody>{foldersShown ? slice(branches).map(branchRow) : shown.map(itemRow)}</tbody>
                </table>
              </div>
              <Pages
                page={page}
                pages={pages}
                change={(n) => {
                  setOffset((n - 1) * size)
                  setMenu('')
                }}
              />
            </>
          ) : (
            <div className="empty-state archive-empty">
              <span className="empty-symbol">
                <Icon name={trash ? 'trash' : filtered ? 'search' : 'folder'} size={30} />
              </span>
              <h2>
                {filtered
                  ? '일치하는 자료가 없습니다'
                  : trash
                    ? '휴지통이 비어 있습니다'
                    : showStudies
                      ? '등록된 연구가 없습니다'
                      : recent
                        ? '최근 열어본 자료가 없습니다'
                        : '열람할 수 있는 자료가 없습니다'}
              </h2>
              {filtered ? (
                <>
                  <p>검색어 또는 필터를 바꿔 다시 찾아보세요.</p>
                  <div className="switch-actions">
                    <button className="button" onClick={() => searchBox.current?.focus()}>
                      검색어 수정
                    </button>
                    <button className="button" onClick={resetFilters}>
                      필터 초기화
                    </button>
                    <button className="button dark" onClick={() => go('all')}>
                      전체 자료 보기
                    </button>
                  </div>
                </>
              ) : (
                !trash &&
                (showStudies ? (
                  addStudy
                ) : recent && active.length ? (
                  <button className="button" onClick={() => go('all')}>
                    전체 자료 보기
                  </button>
                ) : (
                  mayAdd && (
                    <button className="button dark" onClick={upload}>
                      첫 자료 추가
                    </button>
                  )
                ))
              )}
            </div>
          )}
        </section>
      </div>
      {moving && (
        <Dialog
          title="자료 이동"
          close={() => {
            if (!saving) setMoveItem(undefined)
          }}
        >
          <div className="folder-path">
            이동할 자료 <b>{moving.name}</b>현재 위치{' '}
            <b>
              {moving.project} / {moving.research}
            </b>
          </div>
          <strong>이동할 연도 / 사업 / 연구</strong>
          <div className="move-options">
            {allowedTargets.map((s) => (
              <button className="button" key={s.id} aria-pressed={target === s.id} onClick={() => chooseTarget(s.id)}>
                <img src={folderIcon} alt="" />
                {s.year}년 · {s.project} / {s.research}
                {target === s.id && <img src={checkIcon} alt="선택" />}
              </button>
            ))}
            {!allowedTargets.length && <p>이동할 수 있는 다른 참여 연구가 없습니다.</p>}
          </div>
          <p>
            <img src={infoIcon} alt="" /> 자료와 모든 버전, 댓글, 검토 이력을 함께 옮깁니다. 참여자 열람과 AI 검색은 새
            연구의 참여자를 기준으로 합니다.
          </p>
          {moveError && (
            <p role="alert" className="form-error">
              {moveError}
            </p>
          )}
          <div className="switch-actions">
            <button className="button" disabled={saving} onClick={() => setMoveItem(undefined)}>
              취소
            </button>
            <button
              className="button dark"
              disabled={saving || !allowedTargets.some((s) => s.id === target)}
              onClick={moveFile}
            >
              <img src={moveIcon} alt="" />
              선택한 연구로 이동
            </button>
          </div>
        </Dialog>
      )}
      {undo && (
        <div className="toast" role="status">
          {undo.name} 자료를 이동했어요.
          <button onClick={undoMove} disabled={saving}>
            실행 취소
          </button>
          <button aria-label="이동 알림 닫기" onClick={() => setUndo(undefined)}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
      {edit && (
        <FolderEditor
          {...edit}
          close={() => setEdit(undefined)}
          members={members}
          studies={studies}
          count={count}
          me={me}
          saving={saving}
          save={(input, fail) =>
            void mutate(
              () => service.saveFolder(input),
              (id) => {
                setEdit(undefined)
                go(input.projectId ? `study:${id}` : `project:${id}`)
                notify((input.projectId ? '연구를 ' : '사업을 ') + (input.id ? '변경했어요.' : '추가했어요.'))
              },
              fail
            )
          }
        />
      )}
    </>
  )
}
