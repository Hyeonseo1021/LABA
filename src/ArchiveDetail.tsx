import { useState } from 'react'
import type { FormEvent } from 'react'
import { Dialog } from './AccountUI'
import { eligibleReviewers, fileLimit } from './archive'
import { formatDate, formatSize, visibilityLabel } from './data'
import type { ArchiveItem, ArchiveComment, FileVersion } from './data'
import type { useArchive } from './useArchive'
import Icon from './Icons'
import { ArchivePreview } from './ArchivePreview'

export const versionName = (n: number) => 'v1.' + (n - 1)
const status = {
  none: '검토 전',
  requested: '검토 중',
  changes: '수정 요청',
  approved: '검토 완료',
  cancelled: '요청 취소',
}
type Task = 'request' | 'changes' | 'approved' | 'revise'
const headings = { request: '검토 요청', changes: '수정 요청', approved: '검토 완료', revise: '새 버전 올리기' }
const actions = {
  request: '검토 요청 보내기',
  changes: '수정 요청 보내기',
  approved: '검토 완료',
  revise: '올리고 재검토 요청',
}

type Props = {
  item: ArchiveItem
  me: string
  archive: ReturnType<typeof useArchive>
  back: () => void
  remove: () => void
  notify: (text: string) => void
  download: (item: ArchiveItem) => void
}
export function ArchiveDetail({ item, me, archive, back, remove, notify, download }: Props) {
  const {
    service,
    mutate,
    saving,
    data: { members },
  } = archive
  const [tab, setTab] = useState<'comments' | 'info' | 'versions'>('comments')
  const [revision, pick] = useState<number>()
  const [dialog, show] = useState<{ task: Task; version: number; requestId?: string; status?: string }>()
  const task = dialog?.task
  const [error, fail] = useState('')
  const [search, find] = useState('')
  const [comment, write] = useState('')
  const [page, setPage] = useState('')
  const [reply, setReply] = useState<ArchiveComment>()
  const owner = item.ownerId === me
  const nas = item.source === 'nas'
  const candidates = eligibleReviewers(members, item).filter((m) => m.name.includes(search.trim()))
  const version = item.versions?.find((v) => v.version === revision)
  const fileAt = (v: FileVersion): ArchiveItem => ({
    ...item,
    version: v.version,
    fileName: v.fileName,
    mimeType: v.mimeType,
    size: v.size,
  })
  const file = version ? fileAt(version) : item
  const latest = item.version === file.version
  const reviews = item.reviews?.filter((r) => r.version === file.version) ?? []
  const request = reviews[0]
  const state = request?.status ?? (latest ? item.reviewStatus : 'none')
  const pending = state === 'requested'
  const comments = item.comments.filter((c) => (c.version ?? 1) === file.version)
  const previous = item.reviews?.find((r) => r.version < file.version && r.status === 'changes')
  function choose(n: number) {
    pick(n === item.version ? undefined : n)
    setTab('comments')
    setReply(undefined)
    write('')
    setPage('')
  }
  function open(task: Task) {
    fail('')
    find('')
    show({ task, version: file.version, requestId: request?.id, status: request?.status })
  }
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dialog || !task) return
    if (
      !latest ||
      dialog.version !== file.version ||
      dialog.requestId !== request?.id ||
      dialog.status !== request?.status
    )
      return fail('검토 상태가 바뀌었습니다. 창을 닫고 최신 요청을 확인해 주세요.')
    const data = new FormData(event.currentTarget)
    const message = String(data.get('note') || '').trim()
    const reviewer = String(data.get('reviewer') || '')
    const revised = data.get('file')
    if (task === 'request' && !candidates.some((m) => m.userId === reviewer)) return fail('검토자를 선택하세요.')
    if ((task === 'changes' || task === 'revise') && !message) return fail('내용을 입력해 주세요.')
    if (task === 'revise' && (!(revised instanceof File) || !revised.name || revised.size > fileLimit))
      return fail('50MB 이하 파일을 선택하세요.')
    const run = async () => {
      if (task === 'request') return service.review(item.id, reviewer, String(data.get('due') || ''), message)
      if (!request) throw Error('검토 요청을 다시 확인하세요.')
      if (task === 'revise') return service.revise(item.id, request.id, revised as File, message)
      return service.respond(item.id, request.id, task, message)
    }
    void mutate(
      run,
      () => {
        show(undefined)
        pick(undefined)
        setTab('comments')
        notify(task === 'revise' ? '수정본을 올리고 재검토를 요청했어요.' : headings[task] + ' 처리가 끝났어요.')
      },
      fail
    )
  }
  function feedback(resolve?: string) {
    void mutate(
      () =>
        service.feedback(item.id, file.version, comment.trim(), page ? Number(page) : undefined, reply?.id, resolve),
      () => {
        if (!resolve) {
          write('')
          setPage('')
          setReply(undefined)
        }
      },
      notify
    )
  }
  const renderComment = (entry: ArchiveComment) => (
    <div key={entry.id} className={'comment ' + (entry.parentId ? 'child' : '')}>
      <div>
        <strong>{entry.author}</strong>
        <small>
          {formatDate(entry.createdAt)} · {versionName(entry.version ?? 1)} {entry.page && '· ' + entry.page + '페이지'}
        </small>
      </div>
      <p>{entry.body}</p>
      {!entry.parentId && (
        <>
          <button className="text-button" onClick={() => setReply(entry)}>
            답글
          </button>
          {owner || entry.authorId === me ? (
            <button className="text-button" disabled={saving} onClick={() => feedback(entry.id)}>
              {entry.resolved ? '해결 취소' : '해결 처리'}
            </button>
          ) : (
            entry.resolved && <small>해결됨</small>
          )}
          {comments.filter((c) => c.parentId === entry.id).map(renderComment)}
        </>
      )}
    </div>
  )
  const info = [
    ['자료명', item.name],
    ['자료 유형', item.category],
    ['파일명', file.fileName],
    ['파일 크기', formatSize(file.size)],
    ['소속 연구', item.research],
    ['등록자', item.owner],
    ['등록일', formatDate(item.createdAt)],
    ['최신 버전', versionName(item.version)],
    ['열람 대상', visibilityLabel(item.visibility)],
    ['AI 검색', item.aiSearch ? '허용 · ' + visibilityLabel(item.aiAudience) : '제외'],
    ['자료 설명', item.description],
  ]
  return (
    <>
      <div className="breadcrumb">
        <Icon name="folder" size={16} />
        <span>
          {item.year}년　›　{item.project}　›　{item.research}
        </span>
      </div>
      <div className="detail-heading">
        <button className="text-button" onClick={back}>
          <Icon name="arrowLeft" /> 자료 목록
        </button>
        <div className="detail-title">
          <Icon name="file" size={24} />
          <div>
            <h1>{item.name}</h1>
            <small>
              {item.research} · {item.category} · {versionName(file.version)}
            </small>
          </div>
        </div>
        <div className="detail-actions">
          {!latest && (
            <button className="text-button" onClick={() => choose(item.version)}>
              최신 버전
            </button>
          )}
          <button className="button dark" onClick={() => download(file)}>
            <Icon name={item.source === 'upload' ? 'download' : 'link'} size={16} />
            {nas ? '경로 복사' : item.source === 'link' ? '링크 열기' : '다운로드'}
          </button>
          {owner && !nas && latest && !pending && (
            <button className="button" onClick={() => open('request')}>
              검토 요청
            </button>
          )}
          {owner && latest && (
            <button className="icon-button bordered" aria-label="자료 삭제" onClick={remove}>
              <Icon name="trash" size={17} />
            </button>
          )}
        </div>
      </div>
      <div className="detail-layout">
        <ArchivePreview key={file.id + ':' + file.version} file={file} download={service.download} />
        <section className="detail-side card">
          <div className="review-strip">
            <span className="badge">{nas ? 'NAS 자료' : pending && previous ? '재검토 중' : status[state]}</span>
            {request && (
              <small>
                {request.reviewer} · {state === 'approved' ? 1 : 0} / 1명 완료
              </small>
            )}
          </div>
          <div className="tabs">
            <button className={tab === 'comments' ? 'active' : ''} onClick={() => setTab('comments')}>
              댓글·검토 {comments.length}
            </button>
            <button className={tab === 'info' ? 'active' : ''} onClick={() => setTab('info')}>
              자료 정보
            </button>
            <button className={tab === 'versions' ? 'active' : ''} onClick={() => setTab('versions')}>
              버전 기록
            </button>
          </div>
          {tab === 'info' ? (
            <div className="info-list">
              {info.map(
                ([label, value]) =>
                  value && (
                    <div className="info-row" key={label}>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </div>
                  )
              )}
            </div>
          ) : tab === 'versions' ? (
            <div className="version-history">
              {!item.versions?.length && (
                <p>{nas ? 'NAS 원본은 연구실에서 관리합니다.' : '저장된 파일 버전이 없습니다.'}</p>
              )}
              {item.versions?.map((v) => (
                <article key={v.version}>
                  <b>
                    {versionName(v.version)} · {v.version === item.version ? '최신' : '이전 버전'}
                  </b>
                  <p>
                    {formatDate(v.createdAt)} · {v.uploader} · {v.fileName}
                  </p>
                  <p>{v.changes || '최초 등록'}</p>
                  {item.reviews
                    ?.filter((r) => r.version === v.version)
                    .map((r) => (
                      <p key={r.id}>
                        {status[r.status]} · {r.reviewer} {r.response}
                      </p>
                    ))}
                  <button className="text-button" onClick={() => choose(v.version)}>
                    미리보기
                  </button>
                  <button className="text-button" onClick={() => download(fileAt(v))}>
                    다운로드
                  </button>
                </article>
              ))}
            </div>
          ) : nas ? (
            <p className="form-note">내부 문서에는 댓글과 검토 내용을 저장하지 않습니다.</p>
          ) : (
            <div className="detail-tab-content">
              <div className="comment-list">
                {request && (
                  <div className="review-note">
                    <strong>
                      {item.owner} → {request.reviewer} · {versionName(request.version)}
                    </strong>
                    {request.due && <small>기한 {request.due}</small>}
                    <p>{request.note || '자료를 확인해 주세요.'}</p>
                    {request.response && (
                      <p>
                        <b>{status[state]}</b>　{request.response}
                      </p>
                    )}
                  </div>
                )}
                {previous && (
                  <div className="review-note">
                    <b>이전 검토 기록 · {versionName(previous.version)}</b>
                    <p>{previous.response}</p>
                  </div>
                )}
                {!comments.length && <p className="muted">아직 댓글이 없습니다.</p>}
                {comments.filter((c) => !c.parentId).map(renderComment)}
              </div>
              {reply && (
                <button className="text-button" onClick={() => setReply(undefined)}>
                  {reply.author}님에게 답글 · 취소 ×
                </button>
              )}
              <form
                className="comment-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (comment.trim()) feedback()
                }}
              >
                <textarea
                  aria-label="댓글"
                  maxLength={5000}
                  value={comment}
                  onChange={(e) => write(e.target.value)}
                  placeholder="의견을 남겨 주세요. @로 팀원 언급"
                />
                <button className="button dark" disabled={saving || !comment.trim()}>
                  등록
                </button>
              </form>
              {/@[^@\s]*$/.test(comment) && (
                <div className="mention-list">
                  {members
                    .filter(
                      (m) =>
                        m.name.includes(comment.split('@').pop() || '') &&
                        (m.userId === item.ownerId ||
                          item.visibility === 'all' ||
                          (item.visibility === 'participants' && item.participantIds?.includes(m.userId)))
                    )
                    .map((m) => (
                      <button
                        key={m.userId}
                        className="text-button"
                        onClick={() => write(comment.slice(0, comment.lastIndexOf('@')) + '@' + m.name + ' ')}
                      >
                        {m.name}
                      </button>
                    ))}
                </div>
              )}
              <div className="review-controls">
                {item.source === 'upload' && (
                  <input
                    aria-label="댓글 페이지"
                    type="number"
                    min={1}
                    max={100000}
                    placeholder="페이지 (선택)"
                    value={page}
                    onChange={(e) => setPage(e.target.value)}
                  />
                )}
                {latest && pending && request?.reviewerId === me && (
                  <>
                    <button className="button" onClick={() => open('changes')}>
                      수정 요청
                    </button>
                    <button className="button dark" onClick={() => open('approved')}>
                      검토 완료
                    </button>
                  </>
                )}
                {latest && owner && state === 'changes' && item.source === 'upload' && (
                  <button className="button dark" onClick={() => open('revise')}>
                    새 버전 올리고 재검토 요청
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
      {task && (
        <Dialog
          title={headings[task]}
          close={() => {
            if (!saving) show(undefined)
          }}
        >
          <form className="workspace-form" onSubmit={send}>
            <div className="summary-box">
              {item.name} · {versionName(item.version)}
            </div>
            {task === 'request' && (
              <>
                <label className="field">
                  검토자 *<input value={search} placeholder="이름으로 검색" onChange={(e) => find(e.target.value)} />
                </label>
                <select aria-label="검토자 선택" name="reviewer" className="review-select" required defaultValue="">
                  <option value="">
                    {candidates.length ? '구성원을 선택하세요' : '열람할 수 있는 다른 구성원이 없습니다.'}
                  </option>
                  {candidates.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <label className="field">
                  검토 기한 (선택)
                  <input type="date" name="due" />
                </label>
              </>
            )}
            {task === 'revise' && (
              <label className="field">
                수정본 · {versionName(item.version + 1)} (최대 50MB)
                <input type="file" name="file" required />
              </label>
            )}
            <label className="field">
              {task === 'changes'
                ? '수정 요청 내용 *'
                : task === 'revise'
                  ? '변경 내용 *'
                  : task === 'request'
                    ? '요청 내용'
                    : '검토 의견 (선택)'}
              <textarea
                rows={4}
                name="note"
                maxLength={task === 'request' ? 2000 : 5000}
                required={task === 'changes' || task === 'revise'}
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="switch-actions">
              <button type="button" className="button" disabled={saving} onClick={() => show(undefined)}>
                취소
              </button>
              <button className="button dark" disabled={saving || (task === 'request' && !candidates.length)}>
                {saving ? '저장 중…' : actions[task]}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
