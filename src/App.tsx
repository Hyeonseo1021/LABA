import { Activity, useEffect, useMemo, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import Icon from './Icons'
import { formatSize, readList, visibilityLabel } from './data'
import type { ArchiveItem, Meeting, Visibility } from './data'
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
import { ArchiveDetail, versionName } from './ArchiveDetail'
import alertIcon from './assets/archive/CircleAlert.svg'
import retryIcon from './assets/archive/RotateCw.svg'
import { useArchiveUpload } from './useArchiveUpload'
import fileText from './assets/archive/FileText.svg'
import { fileLimit } from './archive'
import type { Destination, Draft } from './archive'
import { useArchive } from './useArchive'
import { ArchiveBrowser } from './ArchiveBrowser'
import { linkMeetings, linkedProjects, recentHistory } from './archiveNavigation'
import type { Location } from './archiveNavigation'
import { LocalArchive } from './LocalArchive'

import { Settings, SwitchLab } from './Settings'
import type { WorkspaceProps } from './Settings'

type Page = 'home' | 'meetings' | 'archive' | 'robot' | 'personal'
type View = 'list' | 'detail'
type Modal = 'upload' | 'confirmSave' | 'delete' | 'emptyTrash' | null
function destinationKey(destination: Destination) {
  return destination.studyId ?? 'common'
}

function initialDraft(destination: Destination): Draft {
  const visibility = destination.studyId ? 'participants' : 'private'
  return {
    ...destination,
    source: 'upload',
    file: null,
    name: '',
    category: '연구·실험',
    visibility,
    aiSearch: false,
    aiAudience: visibility,
    location: '',
    description: '',
  }
}

function loadWorkspace(id: string) {
  try {
    return {
      meetings: readList<Meeting>('laba.meetings.v1.' + id),
    }
  } catch {
    return null
  }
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
  if (!saved)
    return (
      <main className="launch">
        <p>연구실 데이터를 읽을 수 없어 저장을 중단했습니다.</p>
        <button className="button" onClick={() => window.location.reload()}>
          다시 시도
        </button>
      </main>
    )
  return <Workspace {...props} saved={saved} />
}

function Workspace(props: WorkspaceProps & { saved: NonNullable<ReturnType<typeof loadWorkspace>> }) {
  const {
    space: { lab, member },
    user,
    saved,
  } = props
  const archive = useArchive(lab, user.id)
  const { service, mutate, saving } = archive
  const { items, projects: tree, studies } = archive.data
  const projects = useMemo(() => linkedProjects(tree, studies), [tree, studies])
  const currentYear = new Date().getFullYear()
  const common = { year: currentYear, project: lab.name, research: '공통 자료' }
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
    const privateEvents = meetings.filter((event) => event.kind === '개인' && event.ownerId !== user.id)
    const all = [...privateEvents, ...next]
    localStorage.setItem('laba.meetings.v1.' + lab.id, JSON.stringify(all))
    setMeetings(all)
  }
  const [switching, setSwitching] = useState(false)
  function switchLab() {
    setMobileNav(false)
    setSwitching(true)
  }
  const [page, setPage] = useState<Page>('home')
  const [view, setView] = useState<View>('list')
  const [scope, setScope] = useState<Location>('recent')
  const historyKey = 'laba.recent.' + lab.id + '.' + user.id
  const [history, setHistory] = useState(() => recentHistory(historyKey))
  const [browserKey, resetBrowser] = useState(0)
  useEffect(() => {
    if (!studies.length) return
    const next = linkMeetings(meetings, studies)
    if (next !== meetings) {
      setMeetings(next)
      try {
        localStorage.setItem('laba.meetings.v1.' + lab.id, JSON.stringify(next))
      } catch {
        setToast('일정의 연구 연결을 저장하지 못했어요.')
      }
    }
  }, [studies, meetings, lab.id])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [modal, setModal] = useState<Modal>(null)
  const [draft, setDraft] = useState<Draft>(() => initialDraft(common))
  const [formError, setFormError] = useState('')
  const [actionId, setActionId] = useState<string | null>(null)
  const [toast, setToast] = useState(props.notice ?? '')
  const [failedDownload, setFailedDownload] = useState<{ item: ArchiveItem; message: string }>()
  const [mobileNav, setMobileNav] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const sidebarAction = sidebarCollapsed ? '사이드바 펼치기' : '사이드바 접기'

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const selected = items.find((item) => item.id === selectedId && !item.deletedAt) ?? null
  const reviewAlerts = items.flatMap((item) => {
    const review = item.reviews?.[0]
    if (!review || item.deletedAt || review.status === 'cancelled') return []
    if (review.status === 'requested' ? review.reviewerId !== user.id : item.ownerId !== user.id) return []
    const label =
      review.status === 'requested'
        ? item.owner + '님이 ' + (review.version > 1 ? '재검토' : '검토') + '를 요청했어요.'
        : review.reviewer + (review.status === 'approved' ? '님이 검토를 완료했어요.' : '님이 수정을 요청했어요.')
    return [
      { item, label, review, key: 'laba.alert.' + lab.id + '.' + user.id + '.' + review.id + '.' + review.status },
    ]
  })
  const [readAlerts, markRead] = useState<string[]>([])
  const unread = reviewAlerts.filter((a) => {
    try {
      return !readAlerts.includes(a.key) && !localStorage.getItem(a.key)
    } catch {
      return !readAlerts.includes(a.key)
    }
  })
  const showDetail = view === 'detail' && !!selected
  const actionItem = items.find((item) => item.id === actionId && !item.deletedAt) ?? null
  const trashItems = items.filter((item) => item.deletedAt)
  const activeItems = items.filter((item) => !item.deletedAt)
  const uploadOptions: Destination[] = [
    common,
    ...studies
      .filter((s) => s.participants.includes(user.id))
      .map(({ id, year, project, research }) => ({ studyId: id, year, project, research })),
  ]
  const uploadTarget = scope.startsWith('study:') ? uploadOptions.find((s) => scope === 'study:' + s.studyId) : common
  useEffect(() => {
    if (saving || archive.loading) return
    if (modal === 'delete' && !actionItem) setModal(null)
    if (view === 'detail' && !selected) {
      setView('list')
      setSelectedId(null)
    }
  }, [saving, archive.loading, modal, view, selected, actionItem])

  function switchPage(next: Page) {
    setPage(next)
    setMobileNav(false)
    if (next === 'archive') {
      setView('list')
      setSelectedId(null)
    }
    if (!saving && (next === 'archive' || next === 'robot' || next === 'meetings')) void archive.refresh()
  }

  function resetFilters() {
    setScope('recent')
    resetBrowser((n) => n + 1)
  }
  function openUpload() {
    if (!uploadTarget) {
      setToast('연구 참여자만 이 연구에 등록할 수 있습니다.')
      return
    }
    setDraft(initialDraft(uploadTarget))
    setFormError('')
    setModal('upload')
  }

  const transfer = useArchiveUpload(lab.id, user.id, setFormError)
  function cancelUpload() {
    transfer.cancel()
    setModal(null)
  }
  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!file) return
    transfer.start(file)
    setDraft((current) => ({ ...current, file, name: file.name }))
    if (file.size <= fileLimit) setFormError('')
  }

  function prepareSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.name.trim()) {
      setFormError('자료명을 입력해 주세요.')
      return
    }
    if (draft.source === 'upload' && !draft.file) {
      setFormError('파일을 선택해 주세요.')
      return
    }
    if (draft.file && draft.file.size > fileLimit) {
      setFormError('파일은 50MB 이하만 등록할 수 있습니다.')
      return
    }
    if (draft.source !== 'upload' && !draft.location.trim()) {
      setFormError(draft.source === 'nas' ? 'NAS 위치를 입력해 주세요.' : '연결할 URL을 입력해 주세요.')
      return
    }
    if (draft.source === 'link') {
      try {
        const url = new URL(draft.location)
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error()
      } catch {
        setFormError('http 또는 https 주소를 입력해 주세요.')
        return
      }
    }
    if (draft.source === 'upload' && !transfer.ready) return
    setFormError('')
    setModal('confirmSave')
  }

  function completeSave() {
    if (draft.source === 'upload' && !transfer.ready) return
    void mutate(
      () => service.save(draft, transfer.ready),
      () => {
        transfer.forget()
        setScope(draft.studyId ? `study:${draft.studyId}` : 'common')
        resetBrowser((n) => n + 1)
        setPage('archive')
        setView('list')
        setModal(null)
        setToast('연구실 아카이브에 저장했어요.')
      },
      (error) => {
        if (draft.source === 'upload') {
          transfer.forget()
          setDraft((current) => ({ ...current, file: null }))
        }
        setFormError(error)
        setModal('upload')
      }
    )
  }

  function openItem(item: ArchiveItem) {
    setHistory(recentHistory(historyKey, item.id))
    setPage('archive')
    setSelectedId(item.id)
    setView('detail')
  }

  async function downloadItem(item: ArchiveItem) {
    if (item.source === 'nas') {
      if (!item.location) {
        setToast('NAS 경로는 등록한 PC와 계정에서만 확인할 수 있습니다.')
        return
      }
      try {
        await navigator.clipboard.writeText(item.location)
        setToast('NAS 경로를 복사했어요.')
      } catch {
        setToast(item.location ?? 'NAS 경로가 없습니다.')
      }
      return
    }
    if (item.source === 'link') {
      if (item.location && /^https?:\/\//i.test(item.location))
        window.open(item.location, '_blank', 'noopener,noreferrer')
      return
    }
    try {
      const blob = await service.download(item)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = item.fileName ?? item.name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setToast('다운로드를 시작했어요.')
    } catch (error) {
      setFailedDownload({ item, message: error instanceof Error ? error.message : '네트워크 연결을 확인해 주세요.' })
    }
  }

  function moveToTrash() {
    if (!actionId) return
    void mutate(
      () => service.trash(actionId),
      () => {
        if (selectedId === actionId) {
          setSelectedId(null)
          setView('list')
        }
        setActionId(null)
        setModal(null)
        setToast('휴지통으로 옮겼어요. 30일 안에 복구할 수 있어요.')
      },
      setToast
    )
  }

  function restore(ids: string[]) {
    if (!ids.length) return
    void mutate(
      () => service.restore(ids),
      () => {
        resetBrowser((n) => n + 1)
        setToast('원래 위치로 복구했어요.')
      },
      setToast
    )
  }

  function emptyTrash() {
    void mutate(
      () => service.purge(trashItems.map((item) => item.id)),
      () => {
        resetBrowser((n) => n + 1)
        setModal(null)
        setToast('휴지통을 비웠어요.')
      },
      (error) => {
        setToast(error)
        setModal(null)
        void archive.refresh()
      }
    )
  }

  const usesDashboardLayout = page === 'home' || page === 'meetings' || page === 'robot'
  const today = now.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })

  return (
    <div className={usesDashboardLayout ? 'app-shell home-shell' : 'app-shell'}>
      <aside
        className={`sidebar${mobileNav ? ' is-open' : ''}${sidebarCollapsed ? ' is-collapsed' : ''}`}
        aria-label={lab.name}
      >
        <div className="brand">
          <strong title={lab.name}>{lab.name}</strong>
          <button
            className="sidebar-toggle icon-button"
            title={sidebarAction}
            aria-label={sidebarAction}
            aria-expanded={!sidebarCollapsed}
            aria-controls="main-nav"
            onClick={() => setSidebarCollapsed((value) => !value)}
          >
            {sidebarCollapsed ? <Icon name="chevronRight" /> : <img src={fold} alt="" />}
          </button>
          <button className="mobile-close icon-button" aria-label="메뉴 닫기" onClick={() => setMobileNav(false)}>
            <Icon name="chevronLeft" />
          </button>
        </div>
        <nav id="main-nav" className="nav-list" aria-label="주 메뉴">
          {nav.map((entry) => (
            <button
              key={entry.page}
              className={`nav-item ${page === entry.page ? 'active' : ''}`}
              aria-label={entry.label}
              aria-current={page === entry.page ? 'page' : undefined}
              title={sidebarCollapsed ? entry.label : undefined}
              onClick={() => switchPage(entry.page)}
            >
              <img src={page === entry.page && entry.activeIcon ? entry.activeIcon : entry.icon} alt="" />
              <span>{entry.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className="help-line flow-link"
            aria-label="도움말 및 가이드"
            title={sidebarCollapsed ? '도움말 및 가이드' : undefined}
            onClick={() => {
              setMobileNav(false)
              setToast('설정의 계정 정보에서 연구실을 전환하거나 구성원을 초대할 수 있습니다.')
            }}
          >
            <img src={help} alt="" />
            <span>도움말 및 가이드</span>
          </button>
          <button
            className="profile"
            aria-label={member.name + ' 프로필 설정'}
            title={sidebarCollapsed ? member.name + ' 프로필 설정' : undefined}
            onClick={() => switchPage('personal')}
          >
            <span className="avatar">{member.name.slice(0, 1)}</span>
            <div>
              <strong>{member.name}</strong>
              <small>{member.position || member.role}</small>
            </div>
          </button>
        </div>
      </aside>
      {mobileNav && <button className="mobile-scrim" aria-label="메뉴 닫기" onClick={() => setMobileNav(false)} />}
      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="메뉴 열기" onClick={() => setMobileNav(true)}>
            <Icon name="menu" />
          </button>
          <strong>{nav.find((entry) => entry.page === page)?.label}</strong>
          <div className="topbar-right">
            {page === 'archive' && <LocalArchive labId={lab.id} userId={user.id} />}
            <span>{today}</span>
            <button
              className="icon-button"
              aria-label="알림"
              onClick={() => {
                setShowAlerts(true)
                if (!saving) void archive.refresh()
              }}
            >
              <img src={bell} alt="" />
              {(reminders.length > 0 || unread.length > 0) && <i className="alert-dot" />}
            </button>
          </div>
        </header>
        {showAlerts && (
          <Dialog title="알림" close={() => setShowAlerts(false)}>
            {reviewAlerts.map(({ item, label, review, key }) => (
              <button
                className="archive-alert"
                key={key}
                onClick={() => {
                  markRead((old) => [...old, key])
                  try {
                    localStorage.setItem(key, 'read')
                  } catch {
                    /* 세션에서만 읽음 처리 */
                  }
                  setShowAlerts(false)
                  openItem(item)
                }}
              >
                <strong>
                  {unread.some((a) => a.key === key) && '● '}
                  {label}
                </strong>
                <span>
                  {item.name} · {versionName(review.version)}
                </span>
                <small>
                  {review.response || review.note} {review.due && ' · 기한 ' + review.due}
                </small>
              </button>
            ))}
            {reminders.map((text, index) => (
              <p key={index}>{text}</p>
            ))}
            {!reminders.length && !reviewAlerts.length && <p>새 알림이 없습니다.</p>}
          </Dialog>
        )}
        {page === 'personal' ? (
          <Settings {...props} switchLab={switchLab} />
        ) : page === 'home' ? (
          <Home
            lab={lab}
            member={member}
            projects={projects}
            now={now}
            meetings={calendar}
            save={saveMeetings}
            openArchive={() => {
              resetFilters()
              switchPage('archive')
            }}
            invite={() => props.actions.go({ page: 'invite', labId: lab.id, existing: true })}
          />
        ) : page === 'meetings' ? (
          <Meetings
            meetings={meetings.filter((e) => e.kind !== '개인')}
            userId={user.id}
            lab={lab}
            projects={projects}
            items={activeItems}
            download={downloadItem}
            preview={service.download}
            now={now}
            save={(next) => saveMeetings([...calendar.filter((e) => e.kind === '개인'), ...next])}
          />
        ) : page === 'robot' ? (
          <LabTools
            key={lab.id}
            space={props.space}
            items={activeItems}
            openItem={openItem}
            userId={user.id}
            saveRegistration={(action, onError) => {
              const saved = props.actions.change((next) => {
                saveRobot(next, lab.id, action)
                return { page: 'archive', labId: lab.id }
              }, onError)
              if (saved && action.type !== 'select')
                setToast(
                  {
                    add: '연구실에 로봇을 등록했어요.',
                    edit: '로봇 정보를 수정했어요.',
                    remove: '로봇 등록을 해제했어요.',
                  }[action.type]
                )
              return saved
            }}
            openArchive={() => {
              resetFilters()
              switchPage('archive')
            }}
          />
        ) : (
          <div className="workspace archive-workspace" aria-busy={archive.loading || saving}>
            {!archive.ready ? (
              <div className="empty-state" role="status">
                {archive.failure ? (
                  <>
                    <p>{archive.failure}</p>
                    <button className="button" disabled={archive.loading} onClick={() => void archive.refresh()}>
                      다시 시도
                    </button>
                  </>
                ) : (
                  '자료를 불러오는 중…'
                )}
              </div>
            ) : (
              <>
                {showDetail && (
                  <ArchiveDetail
                    key={selected.id}
                    item={selected}
                    archive={archive}
                    me={user.id}
                    back={() => setView('list')}
                    remove={() => {
                      setActionId(selected.id)
                      setModal('delete')
                    }}
                    notify={setToast}
                    download={downloadItem}
                  />
                )}
                <Activity mode={showDetail ? 'hidden' : 'visible'}>
                  <ArchiveBrowser
                    key={browserKey}
                    archive={archive}
                    me={user.id}
                    admin={member.role !== '구성원'}
                    history={history}
                    scope={scope}
                    navigate={setScope}
                    upload={openUpload}
                    open={openItem}
                    download={downloadItem}
                    remove={(id) => {
                      setActionId(id)
                      setModal('delete')
                    }}
                    restore={restore}
                    purge={() => setModal('emptyTrash')}
                    notify={setToast}
                  />
                </Activity>
              </>
            )}
          </div>
        )}
      </main>
      {failedDownload && (
        <Dialog title="다운로드 실패" close={() => setFailedDownload(undefined)}>
          <p>
            <img src={alertIcon} alt="" /> {failedDownload.message}
          </p>
          <div className="summary-box">
            <InfoRow label="파일명" value={failedDownload.item.fileName || failedDownload.item.name} />
            <InfoRow
              label="유형·크기"
              value={failedDownload.item.type + ' · ' + formatSize(failedDownload.item.size)}
            />
            <InfoRow label="보관 위치" value={'업로드 · ' + failedDownload.item.research} />
          </div>
          <div className="switch-actions">
            <button
              className="button dark"
              onClick={() => {
                setFailedDownload(undefined)
                void downloadItem(failedDownload.item)
              }}
            >
              <img src={retryIcon} alt="" />
              다시 시도
            </button>
          </div>
        </Dialog>
      )}
      {switching && <SwitchLab {...props} close={() => setSwitching(false)} />}
      {toast && (
        <div className="toast" role="status">
          <Icon name="check" size={16} />
          {toast}
          <button aria-label="알림 닫기" onClick={() => setToast('')}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (!saving && event.target === event.currentTarget) {
              cancelUpload()
              setFormError('')
            }
          }}
        >
          <div
            className={`modal card ${modal === 'upload' ? 'wide-modal' : ''}`}
            role="dialog"
            inert={saving}
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            {modal === 'upload' && (
              <form onSubmit={prepareSave}>
                <div className="modal-header">
                  <h2 id="modal-title">새 자료 추가</h2>
                  <button type="button" className="icon-button" aria-label="닫기" onClick={cancelUpload}>
                    <Icon name="close" />
                  </button>
                </div>
                <div className="upload-body">
                  <div className="source-tabs" role="tablist" aria-label="자료 등록 방식">
                    {(
                      [
                        ['upload', '파일 업로드'],
                        ['nas', 'NAS 위치 등록'],
                        ['link', '링크 연결'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={draft.source === value ? 'active' : ''}
                        onClick={() => {
                          if (draft.source === value) return
                          transfer.cancel()
                          setFormError('')
                          setDraft((current) => ({
                            ...current,
                            source: value,
                            file: value === 'upload' ? current.file : null,
                            location: '',
                            aiSearch: value === 'nas' ? false : current.aiSearch,
                            description: value === 'nas' ? '' : current.description,
                          }))
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {draft.source === 'upload' ? (
                    <>
                      <label className="file-drop">
                        <Icon name="upload" size={24} />
                        <span>
                          <strong>{draft.file?.name ?? '파일을 여기에 놓거나 선택하세요'}</strong>
                          <small>선택 시 비공개 저장소로 전송 · 최대 50MB</small>
                        </span>
                        <span className="button">파일 선택</span>
                        <input type="file" onChange={handleFile} />
                      </label>
                      {draft.file && (
                        <div className="upload-progress">
                          <div>
                            <img src={fileText} alt="" />
                            {formatSize(Math.round(transfer.fraction * draft.file.size))} /{' '}
                            {formatSize(draft.file.size)}
                            <b>
                              {transfer.failed
                                ? '전송 실패'
                                : transfer.ready
                                  ? '전송 완료'
                                  : Math.floor(transfer.fraction * 100) + '%'}
                            </b>
                          </div>
                          <progress value={transfer.fraction} max={1} aria-label="파일 전송률" />
                          {transfer.failed && draft.file.size <= fileLimit && (
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => {
                                setFormError('')
                                transfer.start(draft.file!)
                              }}
                            >
                              다시 시도
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <label className="field">
                      {draft.source === 'nas' ? 'NAS 위치 *' : '외부 링크 *'}
                      <input
                        value={draft.location}
                        onChange={(event) => setDraft((current) => ({ ...current, location: event.target.value }))}
                        placeholder={draft.source === 'nas' ? lab.name + '-NAS / 연구 / ...' : 'https://...'}
                      />
                    </label>
                  )}
                  <div className="form-grid">
                    <label className="field">
                      자료명 *
                      <input
                        maxLength={255}
                        value={draft.name}
                        onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                        placeholder="자료명을 입력해 주세요"
                      />
                    </label>
                    <label className="field">
                      자료 유형
                      <select
                        value={draft.category}
                        onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}
                      >
                        {[
                          '기획·설계',
                          '회의록',
                          '세미나·발표',
                          '연구·실험',
                          '개발·테스트',
                          '행정',
                          '인수인계',
                          '기타',
                        ].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      소속 연구
                      <select
                        value={destinationKey(draft)}
                        onChange={(event) => {
                          const target = uploadOptions.find((entry) => destinationKey(entry) === event.target.value)
                          if (target)
                            setDraft((current) => ({
                              ...current,
                              ...target,
                              studyId: target.studyId,
                              visibility:
                                !target.studyId && current.visibility === 'participants'
                                  ? 'private'
                                  : current.visibility,
                              aiAudience:
                                !target.studyId && current.aiAudience === 'participants'
                                  ? 'private'
                                  : current.aiAudience,
                            }))
                        }}
                      >
                        {uploadOptions.map((entry, index) => (
                          <option key={destinationKey(entry)} value={destinationKey(entry)}>
                            {index === 0 ? '공통 자료' : entry.year + '년 · ' + entry.project + ' / ' + entry.research}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      열람 대상
                      <select
                        value={draft.visibility}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            visibility: event.target.value as Visibility,
                            aiAudience:
                              event.target.value === 'private' ? 'private' : current.studyId ? 'participants' : 'all',
                          }))
                        }
                      >
                        {draft.studyId && <option value="participants">이 연구 참여자</option>}
                        <option value="all">전체 랩 구성원</option>
                        <option value="private">나만</option>
                      </select>
                    </label>
                  </div>
                  {draft.source === 'nas' ? (
                    <p className="form-note">
                      NAS 경로는 이 계정과 PC에만 저장합니다. 서버에는 자료명과 분류, 열람 정보만 저장됩니다.
                    </p>
                  ) : (
                    <>
                      <div className="ai-setting">
                        <label className="switch-row">
                          <span>
                            <strong>AI 검색 허용</strong>
                            <small>검색 대상 여부만 저장합니다. AI 서비스는 아직 연결되지 않았습니다.</small>
                          </span>
                          <input
                            type="checkbox"
                            checked={draft.aiSearch}
                            onChange={(event) =>
                              setDraft((current) => ({ ...current, aiSearch: event.target.checked }))
                            }
                          />
                        </label>
                        {draft.aiSearch && (
                          <label className="field compact">
                            AI 검색 대상
                            <select
                              value={draft.aiAudience}
                              onChange={(event) =>
                                setDraft((current) => ({ ...current, aiAudience: event.target.value as Visibility }))
                              }
                            >
                              {draft.studyId && draft.visibility !== 'private' && (
                                <option value="participants">이 연구 참여자</option>
                              )}
                              {draft.visibility === 'all' && <option value="all">전체 랩 구성원</option>}
                              <option value="private">나만</option>
                            </select>
                          </label>
                        )}
                      </div>
                      <label className="field">
                        자료 설명
                        <textarea
                          maxLength={10000}
                          value={draft.description}
                          onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
                          placeholder="자료의 내용을 간단히 설명해 주세요"
                        />
                      </label>
                    </>
                  )}
                  <div className="form-note">
                    <Icon name="info" size={17} /> 저장하기 전에 민감한 정보가 포함되어 있는지 확인해 주세요.
                  </div>
                  {formError && (
                    <p className="form-error" role="alert">
                      {formError}
                    </p>
                  )}
                </div>
                <div className="modal-footer">
                  <button type="button" className="button" onClick={cancelUpload}>
                    {draft.file && !transfer.ready ? '중단 / 취소' : '취소'}
                  </button>
                  <button type="submit" disabled={draft.source === 'upload' && !transfer.ready} className="button dark">
                    저장 전 확인
                  </button>
                </div>
              </form>
            )}
            {modal === 'confirmSave' && (
              <>
                <div className="modal-header">
                  <h2 id="modal-title">저장 전 확인</h2>
                  <button className="icon-button" aria-label="닫기" onClick={() => setModal('upload')}>
                    <Icon name="close" />
                  </button>
                </div>
                <div className="modal-body">
                  <h3>공개 범위를 확인해 주세요</h3>
                  <p className="muted">자료를 볼 수 있는 사람과 AI 검색 범위를 확인해 주세요.</p>
                  <div className="summary-box">
                    <InfoRow label="파일명" value={draft.name} />
                    <InfoRow label="위치" value={`${draft.project} / ${draft.research}`} />
                    <InfoRow label="열람 대상" value={visibilityLabel(draft.visibility)} />
                    <InfoRow
                      label="AI 검색"
                      value={draft.aiSearch ? `허용 · ${visibilityLabel(draft.aiAudience)}` : '제외'}
                    />
                  </div>
                  <div className="form-note">
                    <Icon name="info" size={17} /> 민감정보가 포함되지 않았는지 확인한 뒤 저장해 주세요.
                  </div>
                </div>
                <div className="modal-footer">
                  <button className="button" onClick={() => setModal('upload')}>
                    수정
                  </button>
                  <button className="button dark" disabled={saving} onClick={completeSave}>
                    {saving ? '저장 중…' : '저장하기'}
                  </button>
                </div>
              </>
            )}
            {modal === 'delete' && actionItem && (
              <>
                <div className="modal-header">
                  <h2 id="modal-title">자료를 휴지통으로 옮길까요?</h2>
                  <button className="icon-button" aria-label="닫기" onClick={() => setModal(null)}>
                    <Icon name="close" />
                  </button>
                </div>
                <div className="modal-body">
                  <div className="summary-box">
                    <InfoRow label="파일명" value={actionItem.name} />
                    <InfoRow label="현재 위치" value={`${actionItem.project} / ${actionItem.research}`} />
                    <InfoRow label="복구" value="30일 안에 복구 가능 · 이후 영구 삭제" />
                  </div>
                </div>
                <div className="modal-footer">
                  <button className="button" onClick={() => setModal(null)}>
                    취소
                  </button>
                  <button className="button danger" disabled={saving} onClick={moveToTrash}>
                    <Icon name="trash" size={16} /> 휴지통으로 이동
                  </button>
                </div>
              </>
            )}
            {modal === 'emptyTrash' && (
              <>
                <div className="modal-header">
                  <h2 id="modal-title">휴지통을 비울까요?</h2>
                  <button className="icon-button" aria-label="닫기" onClick={() => setModal(null)}>
                    <Icon name="close" />
                  </button>
                </div>
                <div className="modal-body">
                  <div className="summary-box">
                    <InfoRow label="삭제 대상" value={`보관 중인 자료 전체 ${trashItems.length}개`} />
                    <InfoRow
                      label="용량"
                      value={`총 ${formatSize(trashItems.reduce((sum, item) => sum + item.size, 0))}`}
                    />
                    <InfoRow label="복구" value="영구 삭제 후 복구할 수 없습니다" />
                  </div>
                </div>
                <div className="modal-footer">
                  <button className="button" onClick={() => setModal(null)}>
                    취소
                  </button>
                  <button className="button danger" disabled={saving} onClick={emptyTrash}>
                    <Icon name="trash" size={16} /> 영구 삭제
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="info-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

export default App
