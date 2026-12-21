import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import Icon from './Icons'
import { archiveKey, buildTree, formatDate, formatSize, readList, visibilityLabel, withoutExamples } from './data'
import type { ArchiveItem, Meeting, Project, SourceKind, Visibility } from './data'
import { Dialog } from './AccountUI'
import { LabTools } from './WorkspacePages'
import { saveRobot } from './robot'
import activeRobot from './assets/robot/active.svg'
import Meetings from './Meetings'
import inactiveHome from './assets/meetings/home.svg'
import activeMeetings from './assets/meetings/active.svg'
import Home from './Home'
import { reminderList, visibleEvents } from './schedule'
import bell from './assets/home/bell.svg'
import fold from './assets/home/fold.svg'
import help from './assets/home/help.svg'
import homeIcon from './assets/home/home.svg'
import meetingsIcon from './assets/home/calendar.svg'
import archiveIcon from './assets/home/archive.svg'
import robotIcon from './assets/home/robot.svg'
import profileIcon from './assets/home/profile.svg'
import './workspace.css'
import { readBlob, removeBlob, saveBlob } from './blobStore'

import { Settings, SwitchLab } from './Settings'
import type { WorkspaceProps } from './Settings'

type Page = 'home' | 'meetings' | 'archive' | 'robot' | 'personal'
type View = 'list' | 'detail' | 'trash'
type Modal = 'upload' | 'confirmSave' | 'delete' | 'emptyTrash' | 'review' | 'project' | null
type Destination = Pick<ArchiveItem, 'year' | 'project' | 'research'>
type Draft = Destination & { source: SourceKind; file: File | null; name: string; type: string; category: string; visibility: Visibility; aiSearch: boolean; aiAudience: Visibility; location: string; description: string }

function destinationKey({ year, project, research }: Destination) {
  return JSON.stringify([year, project, research])
}

function initialDraft(destination: Destination): Draft {
  return { ...destination, source: 'upload', file: null, name: '', type: '', category: '연구 결과', visibility: 'participants', aiSearch: false, aiAudience: 'participants', location: '', description: '' }
}

function loadWorkspace(id: string) {
  try {
    return {
      records: withoutExamples(readList<ArchiveItem>(archiveKey(id))),
      projects: readList<Project>('laba.projects.v1.' + id),
      meetings: readList<Meeting>('laba.meetings.v1.' + id),
    }
  } catch { return null }
}

function sourceLabel(source: SourceKind) {
  return source === 'upload' ? '업로드' : source === 'nas' ? 'NAS' : '외부 연결'
}

const nav: { page: Page; label: string; icon: string; activeIcon?: string }[] = [
  { page: 'home', label: '홈', icon: inactiveHome, activeIcon: homeIcon },
  { page: 'meetings', label: '세미나 및 미팅', icon: meetingsIcon, activeIcon: activeMeetings },
  { page: 'archive', label: '연구 아카이브', icon: archiveIcon },
  { page: 'robot', label: '랩 AI 및 로봇', icon: robotIcon, activeIcon: activeRobot },
  { page: 'personal', label: '설정', icon: profileIcon },
]

function App(props: WorkspaceProps) {
  const [saved] = useState(() => loadWorkspace(props.space.lab.id))
  if (!saved) return <main className="launch"><p>연구실 데이터를 읽을 수 없어 저장을 중단했습니다.</p>
    <button className="button" onClick={() => window.location.reload()}>다시 시도</button></main>
  return <Workspace {...props} saved={saved} />
}

function Workspace(props: WorkspaceProps & { saved: NonNullable<ReturnType<typeof loadWorkspace>> }) {
  const { space: { lab, member }, user, saved } = props
  const storageKey = archiveKey(lab.id)
  const currentYear = new Date().getFullYear()
  const common = { year: currentYear, project: lab.name, research: '공통 자료' }
  const [projects, setProjects] = useState(saved.projects)
  const [meetings, setMeetings] = useState(saved.meetings)
  const [showAlerts, setShowAlerts] = useState(false)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000)
    return () => window.clearInterval(timer)
  }, [])
  const calendar = visibleEvents(meetings, user.id)
  const reminders = reminderList(calendar, user.id, now)
  function saveMeetings(next: Meeting[]) {
    const privateEvents = meetings.filter(event => event.kind === '개인' && event.ownerId !== user.id)
    const all = [...privateEvents, ...next]
    localStorage.setItem('laba.meetings.v1.' + lab.id, JSON.stringify(all))
    setMeetings(all)
  }
  const [switching, setSwitching] = useState(false)
  function switchLab() { setMobileNav(false); setSwitching(true) }
  const [page, setPage] = useState<Page>('home')
  const [view, setView] = useState<View>('list')
  const [records, setItems] = useState(saved.records)
  // The preview has no project roster yet. Only lab-wide uploads are shared across local accounts.
  const items = useMemo(() => records.filter(item => !item.ownerId || item.ownerId === user.id || item.visibility === 'all'), [records, user.id])
  const [research, setResearch] = useState<Destination | null>(null)
  const [year, setYear] = useState('all')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [aiFilter, setAiFilter] = useState('all')
  const [filterOpen, setFilterOpen] = useState(false)
  const [sort, setSort] = useState<'newest' | 'name'>('newest')
  const tableArea = useRef<HTMLDivElement>(null)
  const [rowsPerPage, setRowsPerPage] = useState(1)
  const [firstRecord, setFirstRecord] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detailTab, setDetailTab] = useState<'comments' | 'info' | 'versions'>('comments')
  const [modal, setModal] = useState<Modal>(null)
  const [draft, setDraft] = useState<Draft>(() => initialDraft(common))
  const [formError, setFormError] = useState('')
  const [actionId, setActionId] = useState<string | null>(null)
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [toast, setToast] = useState(props.notice ?? '')
  const [comment, setComment] = useState('')
  const [reviewerId, setReviewerId] = useState('')
  const reviewers = lab.members.filter(m => m.userId !== user.id)
  const [reviewDue, setReviewDue] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const sidebarAction = sidebarCollapsed ? '사이드바 펼치기' : '사이드바 접기'
  const [selectedTrashIds, setSelectedTrashIds] = useState<string[]>([])

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(records)) }
    catch { setToast('자료 목록을 저장하지 못했습니다. 이 PC의 저장 공간을 확인해 주세요.') }
  }, [records, storageKey])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const selected = items.find(item => item.id === selectedId) ?? null
  const actionItem = items.find(item => item.id === actionId) ?? null
  const trashItems = items.filter(item => item.deletedAt)
  const activeItems = items.filter(item => !item.deletedAt)
  const projectTree = buildTree(projects, activeItems)
  const destinations = projectTree.flatMap(branch => branch.research.map(name => ({ ...branch, research: name })))
  const uploadOptions = [common, ...destinations.filter(entry => destinationKey(entry) !== destinationKey(common))]
  const years = [...new Set([...projectTree.map(p => p.year), ...trashItems.map(i => i.year)])].sort((a,b) => b-a)
  const emptyArchive = !activeItems.length
  const emptyView = view === 'trash' ? !trashItems.length : emptyArchive

  useEffect(() => {
    let url: string | null = null
    let active = true
    if (view !== 'detail' || !selected || selected.source !== 'upload') { setPreviewUrl(null); return }
    readBlob(lab.id + ':' + selected.id).then(blob => {
      if (!active || !blob || !['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(blob.type)) return
      url = URL.createObjectURL(blob)
      setPreviewUrl(url)
    }).catch(() => { if (active) setPreviewUrl(null) })
    return () => { active = false; if (url) URL.revokeObjectURL(url); setPreviewUrl(null) }
  }, [lab.id, selectedId, view, selected?.source])

  const visibleItems = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase()
    return items.filter(item => {
      if (view === 'trash' ? !item.deletedAt : !!item.deletedAt) return false
      if (research && destinationKey(item) !== destinationKey(research)) return false
      if (year !== 'all' && item.year !== Number(year)) return false
      if (normalized && !`${item.name} ${item.research} ${item.category} ${item.description ?? ''}`.toLocaleLowerCase().includes(normalized)) return false
      if (typeFilter !== 'all' && item.type !== typeFilter) return false
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false
      if (aiFilter !== 'all' && item.aiSearch !== (aiFilter === 'yes')) return false
      return true
    }).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'ko') : b.updatedAt.localeCompare(a.updatedAt))
  }, [items, view, research, year, search, typeFilter, sourceFilter, aiFilter, sort])

  const hasRows = visibleItems.length > 0
  useLayoutEffect(() => {
    const area = tableArea.current
    const header = area?.querySelector('thead')
    if (!hasRows || !area || !header) return
    const measure = () => {
      const row = area.querySelector('tbody tr')
      if (!row) return
      const available = area.getBoundingClientRect().height - header.getBoundingClientRect().height
      const rowHeight = row.getBoundingClientRect().height
      if (rowHeight > 0) setRowsPerPage(Math.max(1, Math.floor((available - 1) / rowHeight)))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(area)
    observer.observe(header)
    return () => observer.disconnect()
  }, [page, view, hasRows])

  // Keep the first visible record on screen when the window changes size.
  const pageCount = Math.max(1, Math.ceil(visibleItems.length / rowsPerPage))
  const pageNumber = Math.min(pageCount, Math.floor(firstRecord / rowsPerPage) + 1)
  const shownItems = visibleItems.slice((pageNumber - 1) * rowsPerPage, pageNumber * rowsPerPage)
  function setPageNumber(number: number) {
    setFirstRecord((number - 1) * rowsPerPage)
    setOpenMenu(null)
  }
  const activeFilters = Number(typeFilter !== 'all') + Number(sourceFilter !== 'all') + Number(aiFilter !== 'all')

  function browse(nextResearch: Destination | null, nextYear = 'all') {
    setResearch(nextResearch)
    setYear(nextYear)
    setView('list')
    setPageNumber(1)
  }

  function showTrash() {
    resetFilters()
    setView('trash')
    setPageNumber(1)
    setSelectedId(null)
    setSelectedTrashIds([])
  }

  function switchPage(next: Page) {
    setPage(next); setMobileNav(false); setOpenMenu(null)
    if (next === 'archive') { setView('list'); setSelectedId(null) }
  }

  function resetFilters() {
    setYear('all'); setSearch(''); setTypeFilter('all'); setSourceFilter('all'); setAiFilter('all'); setResearch(null); setPageNumber(1); setFilterOpen(false)
  }

  function openUpload() {
    setDraft(initialDraft(research ?? common)); setFormError(''); setModal('upload')
  }

  function addProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const project = String(fields.get('project')).trim()
    const name = String(fields.get('research')).trim()
    const year = Number(fields.get('year'))
    if (!project || !name) { setFormError('사업명과 연구명을 입력해 주세요.'); return }
    const next = { year, project, research: name }
    if (uploadOptions.some(entry => destinationKey(entry) === destinationKey(next))) {
      setFormError('이 사업에 같은 이름의 연구가 있습니다.'); return
    }
    const entries = buildTree([...projects, { year, project, research: [name] }], [])
    try { localStorage.setItem('laba.projects.v1.' + lab.id, JSON.stringify(entries)) }
    catch { setFormError('사업을 저장하지 못했습니다. 저장 공간을 확인해 주세요.'); return }
    setProjects(entries)
    resetFilters()
    browse(next, String(year))
    setModal(null)
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    if (!file) return
    setDraft(current => ({ ...current, file, name: file.name, type: file.name.split('.').pop()?.toUpperCase() ?? '파일' }))
    setFormError('')
  }

  function prepareSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.name.trim()) { setFormError('자료명을 입력해 주세요.'); return }
    if (draft.source === 'upload' && !draft.file) { setFormError('파일을 선택해 주세요.'); return }
    if (draft.file && draft.file.size > 100 * 1024 * 1024) { setFormError('파일은 100MB 이하만 등록할 수 있습니다.'); return }
    if (draft.source !== 'upload' && !draft.location.trim()) { setFormError(draft.source === 'nas' ? 'NAS 위치를 입력해 주세요.' : '연결할 URL을 입력해 주세요.'); return }
    if (draft.source === 'link') {
      try { const url = new URL(draft.location); if (!['http:', 'https:'].includes(url.protocol)) throw new Error() } catch { setFormError('http 또는 https 주소를 입력해 주세요.'); return }
    }
    setFormError(''); setModal('confirmSave')
  }

  async function completeSave() {
    const id = crypto.randomUUID()
    try {
      if (draft.file) await saveBlob(lab.id + ':' + id, draft.file)
      const now = new Date().toISOString()
      const researchYear = draft.year
      const item: ArchiveItem = { id, name: draft.name.trim(), source: draft.source, type: draft.source === 'nas' ? '폴더' : draft.source === 'link' ? (draft.type || '링크') : draft.type, size: draft.file?.size ?? 0, project: draft.project, research: draft.research, year: researchYear, category: draft.category, ownerId: user.id, owner: member.name, createdAt: now, updatedAt: now, visibility: draft.visibility, aiSearch: draft.aiSearch, aiAudience: draft.aiSearch ? draft.aiAudience : 'private', location: draft.source === 'upload' ? undefined : draft.location.trim(), description: draft.description.trim(), reviewStatus: 'none', comments: [], version: 1 }
      setItems(current => [item, ...current])
      resetFilters()
      setPage('archive')
      setView('list')
      setModal(null)
      setToast('자료를 저장했어요.')
    } catch { setFormError('파일을 저장하지 못했습니다. 이 PC의 저장 공간을 확인한 뒤 다시 시도해 주세요.'); setModal('upload') }
  }

  function openItem(item: ArchiveItem) {
    setPage('archive'); setSelectedId(item.id); setDetailTab('comments'); setView('detail'); setOpenMenu(null); setComment('')
  }

  async function downloadItem(item: ArchiveItem) {
    if (item.source === 'nas') {
      try { await navigator.clipboard.writeText(item.location ?? ''); setToast('NAS 경로를 복사했어요.') } catch { setToast(item.location ?? 'NAS 경로가 없습니다.') }
      return
    }
    if (item.source === 'link') {
      if (item.location) window.open(item.location, '_blank', 'noopener,noreferrer')
      return
    }
    try {
      const blob = await readBlob(lab.id + ':' + item.id)
      if (!blob) { setToast('이 PC에서 원본 파일을 찾지 못했습니다.'); return }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = item.name; link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setToast('다운로드를 시작했어요.')
    } catch { setToast('다운로드에 실패했어요. 다시 시도해 주세요.') }
  }

  function moveToTrash() {
    if (!actionId) return
    const now = new Date().toISOString()
    setItems(current => current.map(item => item.id === actionId ? { ...item, deletedAt: now, updatedAt: now } : item))
    if (selectedId === actionId) { setSelectedId(null); setView('list') }
    setActionId(null); setModal(null); setOpenMenu(null); setToast('자료를 휴지통으로 옮겼어요. 휴지통에서 복구할 수 있습니다.')
  }

  function restoreItem(item: ArchiveItem) {
    setItems(current => current.map(entry => entry.id === item.id ? { ...entry, deletedAt: undefined, updatedAt: new Date().toISOString() } : entry))
    setSelectedTrashIds(current => current.filter(id => id !== item.id))
    setToast('원래 위치로 복구했어요.')
  }

  function restoreSelected() {
    if (!selectedTrashIds.length) return
    const ids = new Set(selectedTrashIds)
    const now = new Date().toISOString()
    setItems(current => current.map(item => ids.has(item.id) && item.deletedAt ? { ...item, deletedAt: undefined, updatedAt: now } : item))
    setSelectedTrashIds([])
    setToast(`${ids.size}개 자료를 원래 위치로 복구했어요.`)
  }

  async function emptyTrash() {
    try {
      await Promise.all(trashItems.map(item => removeBlob(lab.id + ':' + item.id)))
      setItems(current => current.filter(item => !trashItems.some(trashed => trashed.id === item.id))); setSelectedTrashIds([]); setModal(null); setToast('휴지통을 비웠어요.'); setPageNumber(1)
    } catch { setModal(null); setToast('휴지통을 비우지 못했습니다. 다시 시도해 주세요.') }
  }

  function sendReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reviewer = reviewers.find(m => m.userId === reviewerId)
    if (!selected || !reviewer) return
    const now = new Date().toISOString()
    setItems(current => current.map(item => item.id === selected.id ? { ...item, reviewStatus: 'requested', reviewerId, reviewer: reviewer.name, reviewDue, reviewNote: reviewNote.trim(), updatedAt: now } : item))
    setModal(null); setToast('검토 요청을 자료에 기록했습니다.')
  }

  function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || !comment.trim()) return
    setItems(current => current.map(item => item.id === selected.id ? { ...item, comments: [...item.comments, { id: crypto.randomUUID(), author: member.name, body: comment.trim(), createdAt: new Date().toISOString() }] } : item))
    setComment(''); setToast('댓글을 등록했어요.')
  }

  const usesDashboardLayout = page === 'home' || page === 'meetings' || page === 'robot'
  const today = now.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })

  return <div className={usesDashboardLayout ? 'app-shell home-shell' : 'app-shell'}>
    <aside className={`sidebar${mobileNav ? ' is-open' : ''}${sidebarCollapsed ? ' is-collapsed' : ''}`} aria-label={lab.name}>
      <div className="brand">
        <strong title={lab.name}>{lab.name}</strong>
        <button className="sidebar-toggle icon-button" title={sidebarAction} aria-label={sidebarAction}
          aria-expanded={!sidebarCollapsed} aria-controls="main-nav" onClick={() => setSidebarCollapsed(value => !value)}>
          {sidebarCollapsed ? <Icon name="chevronRight"/> : <img src={fold} alt=""/>}
        </button>
        <button className="mobile-close icon-button" aria-label="메뉴 닫기" onClick={() => setMobileNav(false)}><Icon name="chevronLeft" /></button>
      </div>
      <nav id="main-nav" className="nav-list" aria-label="주 메뉴">
        {nav.map(entry => <button key={entry.page} className={`nav-item ${page === entry.page ? 'active' : ''}`}
          aria-label={entry.label} aria-current={page === entry.page ? 'page' : undefined}
          title={sidebarCollapsed ? entry.label : undefined} onClick={() => switchPage(entry.page)}>
          <img src={page === entry.page && entry.activeIcon ? entry.activeIcon : entry.icon} alt=""/><span>{entry.label}</span>
        </button>)}
      </nav>
      <div className="sidebar-bottom">
        <button className="help-line flow-link" aria-label="도움말 및 가이드" title={sidebarCollapsed ? '도움말 및 가이드' : undefined}
          onClick={() => { setMobileNav(false); setToast('설정의 계정 정보에서 연구실을 전환하거나 구성원을 초대할 수 있습니다.') }}>
          <img src={help} alt=""/><span>도움말 및 가이드</span>
        </button>
        <button className="profile" aria-label={member.name + ' 프로필 설정'} title={sidebarCollapsed ? member.name + ' 프로필 설정' : undefined} onClick={() => switchPage('personal')}>
          <span className="avatar">{member.name.slice(0, 1)}</span>
          <div><strong>{member.name}</strong><small>{member.position || member.role}</small></div>
        </button>
      </div>
    </aside>
    {mobileNav && <button className="mobile-scrim" aria-label="메뉴 닫기" onClick={() => setMobileNav(false)} />}
    <main className="main-area">
      <header className="topbar">
        <button className="mobile-menu icon-button" aria-label="메뉴 열기" onClick={() => setMobileNav(true)}><Icon name="menu" /></button>
        <strong>{nav.find(entry => entry.page === page)?.label}</strong>
        <div className="topbar-right"><span>{today}</span>
          <button className="icon-button" aria-label="알림" onClick={() => setShowAlerts(true)}>
            <img src={bell} alt=""/>
            {reminders.length > 0 && <i className="alert-dot"/>}
          </button>
        </div>
      </header>
      {showAlerts && <Dialog title="알림" close={() => setShowAlerts(false)}>
        {reminders.length ? reminders.map((text, index) => <p key={index}>{text}</p>) : <p>새 알림이 없습니다.</p>}
      </Dialog>}
      {page === 'personal' ? <Settings {...props} switchLab={switchLab}/> :
        page === 'home' ? <Home lab={lab} member={member} projects={projects} now={now}
          meetings={calendar} save={saveMeetings} openArchive={() => { resetFilters(); switchPage('archive') }}
          invite={() => props.actions.go({ page: 'invite', labId: lab.id, existing: true })}/> :
        page === 'meetings' ? <Meetings meetings={meetings.filter(e => e.kind !== '개인')} userId={user.id}
          lab={lab} projects={projects} items={activeItems} download={downloadItem} now={now}
          save={next => saveMeetings([...calendar.filter(e => e.kind === '개인'), ...next])}/> :
        page === 'robot' ? <LabTools key={lab.id} space={props.space} items={activeItems} openItem={openItem} userId={user.id}
          saveRegistration={(action, onError) => {
            const saved = props.actions.change(next => {
              saveRobot(next, lab.id, action)
              return { page: 'archive', labId: lab.id }
            }, onError)
            if (saved && action.type !== 'select') setToast({
              add: '연구실에 로봇을 등록했어요.', edit: '로봇 정보를 수정했어요.', remove: '로봇 등록을 해제했어요.',
            }[action.type])
            return saved
          }}
          openArchive={() => { resetFilters(); switchPage('archive') }}/> :
      <div className="workspace archive-workspace">
        {view === 'detail' && selected ? <>
          <div className="breadcrumb"><Icon name="folder" size={16} /><span>{selected.year}년</span><Icon name="chevronRight" size={13} /><span>{selected.project}</span><Icon name="chevronRight" size={13} /><span>{selected.research}</span></div>
          <div className="detail-heading"><button className="text-button" onClick={() => setView('list')}><Icon name="arrowLeft" size={18} /> 자료 목록</button><div className="detail-title"><Icon name="file" size={24}/><div><h1>{selected.name}</h1><small>{selected.research} · {sourceLabel(selected.source)} · v{selected.version}.0</small></div></div><div className="detail-actions"><button className="button dark" onClick={() => downloadItem(selected)}><Icon name={selected.source === 'upload' ? 'download' : 'link'} size={16} /> {selected.source === 'upload' ? '다운로드' : selected.source === 'nas' ? '경로 복사' : '링크 열기'}</button><button className="button" onClick={() => { setReviewerId(''); setReviewDue(''); setReviewNote(''); setModal('review') }}>검토 요청</button><button className="icon-button bordered" aria-label="자료 삭제" onClick={() => { setActionId(selected.id); setModal('delete') }}><Icon name="trash" size={17} /></button></div></div>
          <div className="detail-layout"><section className="preview-panel card"><div className="preview-toolbar"><span>{selected.source === 'nas' ? 'NAS 자료 안내' : '문서 미리보기'}</span><span>{previewUrl ? '원본 파일' : '자료 정보'}</span></div>{previewUrl ? <iframe src={previewUrl} title={`${selected.name} 미리보기`} /> : <div className="preview-fallback"><Icon name={selected.source === 'nas' ? 'folder' : 'file'} size={44}/><h2>{selected.name}</h2><p>{selected.source === 'nas' ? '연구실 내부망에서 NAS 경로를 열어 주세요.' : selected.source === 'link' ? '외부 링크로 연결된 자료입니다.' : '이 형식은 미리보기를 지원하지 않습니다.'}</p>{selected.location && <code>{selected.location}</code>}</div>}</section>
            <section className="detail-side card"><div className="review-strip"><span className="badge">{selected.reviewStatus === 'requested' ? '검토 중' : selected.reviewStatus === 'approved' ? '검토 완료' : selected.reviewStatus === 'changes' ? '수정 요청' : '검토 전'}</span>{selected.reviewerId && selected.reviewer && <small>검토자 {selected.reviewer}</small>}</div><div className="tabs" role="tablist" aria-label="자료 상세 탭"><button className={detailTab === 'comments' ? 'active' : ''} onClick={() => setDetailTab('comments')}>댓글·검토 {selected.comments.length}</button><button className={detailTab === 'info' ? 'active' : ''} onClick={() => setDetailTab('info')}>자료 정보</button><button className={detailTab === 'versions' ? 'active' : ''} onClick={() => setDetailTab('versions')}>버전 기록</button></div>
              {detailTab === 'comments' ? <div className="detail-tab-content"><div className="comment-list">{selected.reviewStatus === 'requested' && <div className="review-note"><strong>{selected.reviewerId ? selected.reviewer + '님에게 검토 요청' : '검토 요청'}</strong>{selected.reviewDue && <small>기한 {selected.reviewDue}</small>}<p>{selected.reviewNote || '자료를 확인해 주세요.'}</p></div>}{selected.comments.length ? selected.comments.map(entry => <div className="comment" key={entry.id}><div><strong>{entry.author}</strong><small>{formatDate(entry.createdAt)}</small></div><p>{entry.body}</p></div>) : <p className="muted">아직 댓글이 없습니다.</p>}</div><form className="comment-form" onSubmit={addComment}><textarea aria-label="댓글" placeholder="의견을 남겨 주세요." value={comment} onChange={event => setComment(event.target.value)} /><button className="button dark" disabled={!comment.trim()}>등록</button></form></div> : detailTab === 'info' ? <div className="info-list"><InfoRow label="자료명" value={selected.name}/><InfoRow label="자료 유형" value={`${selected.type} · ${sourceLabel(selected.source)}`}/><InfoRow label="소속 연구" value={selected.research}/><InfoRow label="등록자" value={selected.owner}/><InfoRow label="등록일" value={formatDate(selected.createdAt)}/><InfoRow label="열람 대상" value={visibilityLabel(selected.visibility)}/><InfoRow label="AI 검색" value={selected.aiSearch ? `허용 · ${visibilityLabel(selected.aiAudience)}` : '제외'}/>{selected.description && <div className="description-box"><strong>자료 설명</strong><p>{selected.description}</p></div>}</div> : <div className="version-box"><span className="version-dot"/><div><strong>v{selected.version}.0 · 현재 버전</strong><p>{formatDate(selected.createdAt)} · {selected.owner}님이 등록</p></div></div>}</section></div>
        </> : <>
          <div className="archive-controls">
            <div className="breadcrumb"><Icon name="folder" size={16} /><span>{view === 'trash' ? '휴지통' : research ? `${research.year}년  ›  ${research.project}  ›  ${research.research}` : year === 'all' ? '전체 자료' : year + '년'}</span></div>
            <div className="compact-tree">
              <select aria-label="아카이브 탐색" value={view === 'trash' ? 'trash' : research ? destinationKey(research) : ''}
                onChange={event => {
                  const entry = destinations.find(item => destinationKey(item) === event.target.value)
                  browse(entry ?? null, entry ? String(entry.year) : 'all')
                }}>
                {view === 'trash' && <option disabled value="trash">휴지통</option>}
                <option value="">전체 자료</option>
                {destinations.map(entry => <option key={destinationKey(entry)} value={destinationKey(entry)}>
                  {entry.year}년 · {entry.project} / {entry.research}
                </option>)}
              </select>
              <button className="button" onClick={view === 'trash' ? () => browse(null) : showTrash}>
                <Icon name={view === 'trash' ? 'folder' : 'trash'} size={16}/>
                {view === 'trash' ? '전체 자료' : '휴지통 ' + trashItems.length}
              </button>
            </div>
            {view !== 'trash' && <div className="archive-top-actions">
              <button className="button" onClick={() => { setFormError(''); setModal('project') }}><Icon name="plus" size={16}/> 사업 추가</button>
              {!emptyArchive && <button className="button dark" onClick={openUpload}><Icon name="plus" size={16}/> 새 자료 추가</button>}
            </div>}
          </div>
          {!emptyView && <div className="toolbar"><select aria-label="연도 선택" value={year} onChange={event => { setResearch(null); setYear(event.target.value); setPageNumber(1) }}><option value="all">전체 연도</option>{years.map(y => <option value={y} key={y}>{y}년</option>)}</select><div className="search-field"><Icon name="search" size={19}/><input aria-label="자료 검색" placeholder={view === 'trash' ? '휴지통에서 파일명 검색' : '파일명·연구명·키워드 검색'} value={search} onChange={event => { setSearch(event.target.value); setPageNumber(1) }} />{search && <button aria-label="검색어 지우기" onClick={() => setSearch('')}><Icon name="close" size={15}/></button>}</div><div className="filter-wrap"><button className={`button ${filterOpen ? 'selected' : ''}`} onClick={() => setFilterOpen(open => !open)}><Icon name="filter" size={16}/> 필터 {activeFilters > 0 && <span className="count-pill">{activeFilters}</span>}</button>{filterOpen && <div className="filter-popover card"><strong>자료 필터</strong><label>파일 유형<select value={typeFilter} onChange={event => { setTypeFilter(event.target.value); setPageNumber(1) }}><option value="all">전체</option><option value="PDF">PDF</option><option value="DOCX">DOCX</option><option value="HWPX">HWPX</option><option value="XLSX">XLSX</option><option value="폴더">폴더</option></select></label><label>보관 위치<select value={sourceFilter} onChange={event => { setSourceFilter(event.target.value); setPageNumber(1) }}><option value="all">전체</option><option value="upload">업로드</option><option value="nas">NAS</option><option value="link">외부 연결</option></select></label><label>AI 검색<select value={aiFilter} onChange={event => { setAiFilter(event.target.value); setPageNumber(1) }}><option value="all">전체</option><option value="yes">허용</option><option value="no">제외</option></select></label><button className="button full" onClick={resetFilters}>필터 초기화</button></div>}</div><button className="button" onClick={resetFilters}>전체 초기화</button></div>}
          {view === 'trash' && !emptyView && <div className="notice-bar"><Icon name="info" size={18}/> 복구하면 원래 위치로 돌아갑니다. 휴지통 비우기를 누르면 영구 삭제됩니다.</div>}
          <div className="archive-layout">
            <aside className="tree-panel card">
              <div className="panel-title"><strong>아카이브 탐색</strong><Icon name="folder" size={18}/></div>
              <button className={`tree-all ${!research && view !== 'trash' && year === 'all' ? 'active' : ''}`} onClick={() => { resetFilters(); browse(null) }}>
                <Icon name="archive" size={16}/> 전체 자료 <small>{activeItems.length}</small>
              </button>
              <div className="tree-scroll">
                {!projectTree.length && <p className="tree-hint">사업을 추가하면 연도별로 여기에 표시됩니다.</p>}
                {years.map(branchYear => <div className="tree-year" key={branchYear}>
                  <button onClick={() => browse(null, String(branchYear))}><Icon name="chevronDown" size={15}/> {branchYear}년</button>
                  {projectTree.filter(branch => branch.year === branchYear).map(branch => <div className="tree-project" key={branch.project}>
                    <div className="project-label" title={branch.project}><Icon name="chevronDown" size={14}/><span>{branch.project}</span></div>
                    {branch.research.map(entry => {
                      const location = { year: branchYear, project: branch.project, research: entry }
                      const key = destinationKey(location)
                      return <button className={`tree-research ${research && destinationKey(research) === key && view !== 'trash' ? 'active' : ''}`}
                        key={key} onClick={() => browse(location, String(branchYear))}>
                        <span>{entry}</span><small>{activeItems.filter(item => destinationKey(item) === key).length}</small>
                      </button>
                    })}
                  </div>)}
                </div>)}
              </div>
              <button className={`trash-link ${view === 'trash' ? 'active' : ''}`} onClick={showTrash}>
                <Icon name="trash" size={17}/> 휴지통 <small>{trashItems.length}</small>
              </button>
            </aside>
            <section className="list-panel card"><div className="list-heading"><div><h1>{view === 'trash' ? '휴지통' : research?.research ?? '전체 자료'}</h1>{!emptyView && <p>{view === 'trash' ? `보관 중 ${trashItems.length}개 · 총 ${formatSize(trashItems.reduce((sum, item) => sum + item.size, 0))}` : `자료 ${visibleItems.length}개 · 업로드 ${visibleItems.filter(item => item.source === 'upload').length} · 외부 연결 ${visibleItems.filter(item => item.source === 'link').length} · NAS ${visibleItems.filter(item => item.source === 'nas').length}`}</p>}</div>{!emptyView && <div className="heading-actions">{view === 'trash' && <><button className="button" disabled={!selectedTrashIds.length} onClick={restoreSelected}>선택 항목 복구</button><button className="button danger-outline" disabled={!trashItems.length} onClick={() => setModal('emptyTrash')}>휴지통 비우기</button></>}<select aria-label="정렬 기준" value={sort} onChange={event => setSort(event.target.value as 'newest' | 'name')}><option value="newest">최근 등록한 순</option><option value="name">이름순</option></select></div>}</div>
              {shownItems.length > 0 && <div className="table-wrap" ref={tableArea}><table><thead><tr><th>{view === 'trash' && <input type="checkbox" aria-label="현재 페이지 전체 선택" checked={shownItems.length > 0 && shownItems.every(item => selectedTrashIds.includes(item.id))} onChange={event => { const ids = shownItems.map(item => item.id); setSelectedTrashIds(current => event.target.checked ? [...new Set([...current, ...ids])] : current.filter(id => !ids.includes(id))) }} />}파일명 / 분류 · 보관 위치</th><th>{view === 'trash' ? '삭제한 사람' : '등록자'}</th><th>{view === 'trash' ? '삭제일' : '등록일'}</th><th>{view === 'trash' ? '상태' : 'AI 검색'}</th><th>파일 크기</th><th><span className="sr-only">동작</span></th></tr></thead><tbody>{shownItems.map(item => <tr key={item.id} onClick={() => { if (view !== 'trash') openItem(item) }} className={view === 'trash' ? '' : 'clickable'}><td>{view === 'trash' && <input type="checkbox" aria-label={`${item.name} 선택`} checked={selectedTrashIds.includes(item.id)} onChange={event => setSelectedTrashIds(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} onClick={event => event.stopPropagation()} />}<strong title={item.name}>{item.name}</strong><small>{item.type} · {sourceLabel(item.source)} / {item.research}</small></td><td title={item.owner}>{item.owner}</td><td>{formatDate(item.deletedAt ?? item.createdAt)}</td><td>{view === 'trash' ? <span className="badge">복구 가능</span> : <span className={`badge ${item.aiSearch ? '' : 'muted-badge'}`}>{item.aiSearch ? '검색 허용' : '검색 제외'}</span>}</td><td>{formatSize(item.size)}</td><td className="row-actions"><button className="icon-button" aria-label={`${item.name} 동작`} onClick={event => { event.stopPropagation(); setOpenMenu(openMenu === item.id ? null : item.id) }}><Icon name="more" size={18}/></button>{openMenu === item.id && <div className="row-menu card" onClick={event => event.stopPropagation()}>{view === 'trash' ? <button onClick={() => { restoreItem(item); setOpenMenu(null) }}>복구</button> : <><button onClick={() => openItem(item)}>자료 보기</button><button onClick={() => { void downloadItem(item); setOpenMenu(null) }}>{item.source === 'upload' ? '다운로드' : item.source === 'nas' ? '경로 복사' : '링크 열기'}</button><button className="danger-text" onClick={() => { setActionId(item.id); setModal('delete'); setOpenMenu(null) }}>휴지통으로 이동</button></>}</div>}</td></tr>)}</tbody></table></div>}
              {!shownItems.length && <ArchiveEmpty
                mode={view === 'trash' ? emptyView ? 'trash' : 'search'
                  : research && !search && !activeFilters ? 'research' : emptyArchive ? 'first' : 'search'}
                upload={openUpload} reset={resetFilters}/>}
              {shownItems.length > 0 && <div className="pagination"><button disabled={pageNumber <= 1} onClick={() => setPageNumber(pageNumber - 1)}><Icon name="chevronLeft" size={15}/> 이전</button><span>{pageNumber} / {pageCount}</span><button disabled={pageNumber >= pageCount} onClick={() => setPageNumber(pageNumber + 1)}>다음 <Icon name="chevronRight" size={15}/></button></div>}</section></div>
        </>}
      </div>}
    </main>
    {switching && <SwitchLab {...props} close={() => setSwitching(false)}/>}
    {toast && <div className="toast" role="status"><Icon name="check" size={16}/>{toast}<button aria-label="알림 닫기" onClick={() => setToast('')}><Icon name="close" size={15}/></button></div>}
    {modal === 'project' ? <Dialog title="사업 추가" close={() => setModal(null)}>
      <form className="workspace-form" onSubmit={addProject}>
        <label className="field">사업 연도<input name="year" type="number" min="1900" max="9999" required defaultValue={currentYear}/></label>
        <label className="field">사업명<input name="project" required maxLength={80} placeholder="사업명을 입력해 주세요"/></label>
        <label className="field">연구명<input name="research" required maxLength={80} placeholder="사업에 속한 연구명을 입력해 주세요"/></label>
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <button className="button dark">사업과 연구 추가</button>
      </form>
    </Dialog> : modal && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setModal(null); setFormError('') } }}><div className={`modal card ${modal === 'upload' ? 'wide-modal' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      {modal === 'upload' && <form onSubmit={prepareSave}><div className="modal-header"><h2 id="modal-title">새 자료 추가</h2><button type="button" className="icon-button" aria-label="닫기" onClick={() => setModal(null)}><Icon name="close"/></button></div><div className="upload-body"><div className="source-tabs" role="tablist" aria-label="자료 등록 방식">{([['upload', '파일 업로드'], ['nas', 'NAS 위치 등록'], ['link', '링크 연결']] as const).map(([value, label]) => <button key={value} type="button" className={draft.source === value ? 'active' : ''} onClick={() => setDraft(current => ({ ...current, source: value, file: value === 'upload' ? current.file : null, location: '' }))}>{label}</button>)}</div>{draft.source === 'upload' ? <label className="file-drop"><Icon name="upload" size={24}/><span><strong>{draft.file?.name ?? '파일을 여기에 놓거나 선택하세요'}</strong><small>PDF, DOCX, PPTX, XLSX, HWPX 등 · 최대 100MB</small></span><span className="button">파일 선택</span><input type="file" onChange={handleFile} /></label> : <label className="field">{draft.source === 'nas' ? 'NAS 위치 *' : '외부 링크 *'}<input value={draft.location} onChange={event => setDraft(current => ({ ...current, location: event.target.value }))} placeholder={draft.source === 'nas' ? lab.name + '-NAS / 연구 / ...' : 'https://...'} /></label>}
        <div className="form-grid"><label className="field">자료명 *<input value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} placeholder="자료명을 입력해 주세요" /></label><label className="field">자료 유형<select value={draft.category} onChange={event => setDraft(current => ({ ...current, category: event.target.value }))}><option>연구 결과</option><option>세미나 자료</option><option>회의록</option><option>사업 자료</option><option>원본 데이터</option><option>기타</option></select></label><label className="field">소속 연구<select value={destinationKey(draft)} onChange={event => {
          const target = uploadOptions.find(entry => destinationKey(entry) === event.target.value)
          if (target) setDraft(current => ({ ...current, ...target }))
        }}>{uploadOptions.map((entry, index) => <option key={destinationKey(entry)} value={destinationKey(entry)}>
          {index === 0 ? '공통 자료' : entry.year + '년 · ' + entry.project + ' / ' + entry.research}
        </option>)}</select></label><label className="field">열람 대상<select value={draft.visibility} onChange={event => setDraft(current => ({ ...current, visibility: event.target.value as Visibility, aiAudience: event.target.value === 'private' ? 'private' : 'participants' }))}><option value="participants">이 연구 참여자</option><option value="all">전체 랩 구성원</option><option value="private">나만</option></select></label></div><div className="ai-setting"><label className="switch-row"><span><strong>AI 검색 허용</strong><small>검색 대상 여부만 저장합니다. AI 서비스는 아직 연결되지 않았습니다.</small></span><input type="checkbox" checked={draft.aiSearch} onChange={event => setDraft(current => ({ ...current, aiSearch: event.target.checked }))} /></label>{draft.aiSearch && <label className="field compact">AI 검색 대상<select value={draft.aiAudience} onChange={event => setDraft(current => ({ ...current, aiAudience: event.target.value as Visibility }))}>{draft.visibility !== 'private' && <option value="participants">이 연구 참여자</option>}{draft.visibility === 'all' && <option value="all">전체 랩 구성원</option>}{draft.visibility === 'private' && <option value="private">나만</option>}</select></label>}</div><label className="field">자료 설명<textarea value={draft.description} onChange={event => setDraft(current => ({ ...current, description: event.target.value }))} placeholder="자료의 내용을 간단히 설명해 주세요" /></label><div className="form-note"><Icon name="info" size={17}/> 저장하기 전에 민감한 정보가 포함되어 있는지 확인해 주세요.</div>{formError && <p className="form-error" role="alert">{formError}</p>}</div><div className="modal-footer"><button type="button" className="button" onClick={() => setModal(null)}>취소</button><button type="submit" className="button dark">저장 전 확인</button></div></form>}
      {modal === 'confirmSave' && <><div className="modal-header"><h2 id="modal-title">저장 전 확인</h2><button className="icon-button" aria-label="닫기" onClick={() => setModal('upload')}><Icon name="close"/></button></div><div className="modal-body"><h3>공개 범위를 확인해 주세요</h3><p className="muted">자료를 볼 수 있는 사람과 AI 검색 범위를 확인해 주세요.</p><div className="summary-box"><InfoRow label="파일명" value={draft.name}/><InfoRow label="위치" value={`${draft.project} / ${draft.research}`}/><InfoRow label="열람 대상" value={visibilityLabel(draft.visibility)}/><InfoRow label="AI 검색" value={draft.aiSearch ? `허용 · ${visibilityLabel(draft.aiAudience)}` : '제외'}/></div><div className="form-note"><Icon name="info" size={17}/> 민감정보가 포함되지 않았는지 확인한 뒤 저장해 주세요.</div></div><div className="modal-footer"><button className="button" onClick={() => setModal('upload')}>수정</button><button className="button dark" onClick={() => void completeSave()}>저장하기</button></div></>}
      {modal === 'delete' && actionItem && <><div className="modal-header"><h2 id="modal-title">자료를 휴지통으로 옮길까요?</h2><button className="icon-button" aria-label="닫기" onClick={() => setModal(null)}><Icon name="close"/></button></div><div className="modal-body"><div className="summary-box"><InfoRow label="파일명" value={actionItem.name}/><InfoRow label="현재 위치" value={`${actionItem.project} / ${actionItem.research}`}/><InfoRow label="복구" value="휴지통에서 복구 가능"/></div></div><div className="modal-footer"><button className="button" onClick={() => setModal(null)}>취소</button><button className="button danger" onClick={moveToTrash}><Icon name="trash" size={16}/> 휴지통으로 이동</button></div></>}
      {modal === 'emptyTrash' && <><div className="modal-header"><h2 id="modal-title">휴지통을 비울까요?</h2><button className="icon-button" aria-label="닫기" onClick={() => setModal(null)}><Icon name="close"/></button></div><div className="modal-body"><div className="summary-box"><InfoRow label="삭제 대상" value={`보관 중인 자료 전체 ${trashItems.length}개`}/><InfoRow label="용량" value={`총 ${formatSize(trashItems.reduce((sum, item) => sum + item.size, 0))}`}/><InfoRow label="복구" value="영구 삭제 후 복구할 수 없습니다"/></div></div><div className="modal-footer"><button className="button" onClick={() => setModal(null)}>취소</button><button className="button danger" onClick={() => void emptyTrash()}><Icon name="trash" size={16}/> 영구 삭제</button></div></>}
      {modal === 'review' && selected && <form onSubmit={sendReview}>
        <div className="modal-header"><h2 id="modal-title">검토 요청</h2><button type="button" className="icon-button" aria-label="닫기" onClick={() => setModal(null)}><Icon name="close"/></button></div>
        <div className="modal-body workspace-form">
          <InfoRow label="검토할 자료" value={selected.name}/>
          {!reviewers.length ? <p>검토를 요청할 다른 구성원이 없습니다. 구성원이 연구실에 참여하면 여기서 선택할 수 있습니다.</p> : <>
            <label className="field">검토자<select required value={reviewerId} onChange={event => setReviewerId(event.target.value)}>
              <option value="">구성원을 선택하세요</option>
              {reviewers.map(person => <option value={person.userId} key={person.userId}>{person.name} · {person.position || person.role}</option>)}
            </select></label>
            <label className="field">검토 기한<input type="date" value={reviewDue} onChange={event => setReviewDue(event.target.value)}/></label>
            <label className="field">요청 내용<textarea value={reviewNote} onChange={event => setReviewNote(event.target.value)} placeholder="확인할 내용을 적어 주세요"/></label>
            <p>이 PC에 검토 요청을 기록합니다. 알림은 발송되지 않습니다.</p>
          </>}
        </div>
        <div className="modal-footer"><button type="button" className="button" onClick={() => setModal(null)}>닫기</button>
          {!!reviewers.length && <button className="button dark" disabled={!reviewerId}>검토 요청 기록</button>}
        </div>
      </form>}
    </div></div>}
  </div>
}

function ArchiveEmpty({ mode, upload, reset }: {
  mode: 'first' | 'trash' | 'research' | 'search'; upload: () => void; reset: () => void
}) {
  const [title, text] = {
    first: ['아직 등록된 자료가 없습니다', '파일을 올리거나 외부 링크와 NAS 경로를 등록해 보세요.'],
    trash: ['휴지통이 비어 있습니다', '삭제한 자료는 이곳에서 복구할 수 있습니다.'],
    research: ['이 연구에 등록된 자료가 없습니다', '첫 자료를 추가하면 이 연구에 보관됩니다.'],
    search: ['일치하는 자료가 없습니다', '검색어나 필터를 바꿔 다시 찾아보세요.'],
  }[mode]
  return <div className="empty-state archive-empty">
    <span className="empty-symbol"><Icon name={mode === 'trash' ? 'trash' : mode === 'search' ? 'search' : 'folder'} size={30}/></span>
    <h2>{title}</h2><p>{text}</p>
    {mode === 'search' ? <button className="button" onClick={reset}>검색 조건 초기화</button> :
      mode !== 'trash' && <button className="button dark" onClick={upload}><Icon name="plus" size={16}/> 첫 자료 추가</button>}
  </div>
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return <div className="info-row"><span>{label}</span><strong>{value}</strong></div>
}

export default App
