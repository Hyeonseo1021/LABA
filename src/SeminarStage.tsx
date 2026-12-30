import { useEffect, useRef, useState } from 'react'
import { ArchivePreview } from './ArchivePreview'
import Icon from './Icons'
import type { ArchiveItem, SeminarTalk } from './data'
import type { SessionProps } from './MeetingUI'
import type { PresentationProgress } from './seminarProgress'
import { elapsedMs, moveToPresenter, reconcilePresentation, resetTimer, toggleTimer } from './seminarProgress'
import './seminarStage.css'

type Materials = {
  readonly materials: readonly ArchiveItem[]
  readonly preview: (file: ArchiveItem) => Promise<Blob>
  readonly download: (file: ArchiveItem) => Promise<void>
}

function SpeakerTimer({ progress, save }: {
  readonly progress: PresentationProgress
  readonly save: (value: PresentationProgress) => void
}) {
  const [now, setNow] = useState(Date.now)
  const running = progress.startedAt !== undefined
  useEffect(() => {
    if (!running) return
    const tick = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(tick)
  }, [running])
  const seconds = Math.floor(elapsedMs(progress, now) / 1000)
  const clock = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
  return <div className="stage-timer">
    <span>발표 시간</span>
    <strong role="timer" aria-label="발표 경과 시간">{clock}</strong>
    <div className="meet-actions">
      <button className="mb" onClick={() => save(toggleTimer(progress, Date.now()))}>
        {running ? '일시정지' : progress.elapsed[progress.presenterId] ? '재개' : '타이머 시작'}
      </button>
      <button className="mb plain" onClick={() => save(resetTimer(progress))}>초기화</button>
    </div>
  </div>
}

function TalkMaterials({ talk, materials, preview, download }: Materials & { readonly talk: SeminarTalk }) {
  const [selected, select] = useState<string>()
  const files = talk.materialIds.flatMap(id => materials.find(file => file.id === id) ?? [])
  const file = files.find(item => item.id === selected) ?? files[0]
  if (!file) return <div className="stage-empty">
    <Icon name="file" size={36}/>
    {talk.materialIds.length ? <p>발표 자료를 열 수 없습니다. 자료 위치와 열람 권한을 확인하세요.</p> :
      <p>연결된 자료가 없습니다. 발표 순서 편집에서 자료를 추가하세요.</p>}
  </div>
  return <div className="stage-materials">
    <div className="stage-material-bar">
      {files.length > 1 ? <select aria-label="발표 자료" value={file.id} onChange={e => select(e.target.value)}>
        {files.map((item, i) => <option key={item.id} value={item.id}>{i + 1}. {item.name}</option>)}
      </select> : <b>{file.name}</b>}
      <button className="mb plain" onClick={() => void download(file)}>
        {file.source === 'upload' ? '다운로드' : file.source === 'link' ? '링크 열기' : '경로 복사'}
      </button>
    </div>
    {files.length < talk.materialIds.length && <small>열 수 없는 자료는 목록에서 제외했습니다.</small>}
    <ArchivePreview key={file.id + ':' + file.version} file={file} download={preview}/>
  </div>
}

type StageProps = SessionProps & Materials & { readonly edit: () => void }

export function SeminarStage({ record, lab, update, edit, materials, preview, download }: StageProps) {
  const stage = useRef<HTMLElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [error, report] = useState('')
  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement === stage.current)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  async function toggleFullscreen() {
    report('')
    try {
      if (fullscreen) await document.exitFullscreen()
      else await stage.current?.requestFullscreen()
    } catch (cause) {
      if (!(cause instanceof Error)) throw cause
      report('전체 화면 전환에 실패했습니다. 창을 활성화한 뒤 다시 시도하세요.')
    }
  }
  const talks = record.event.talks ?? []
  const progress = reconcilePresentation(record.presentation, talks)
  if (!progress) return <section className="meet-card stage-empty">
    <Icon name="user" size={36}/>
    <h2>발표자를 등록하세요.</h2>
    <p>발표 순서를 정하고 발표자별 자료를 연결할 수 있어요.</p>
    <button className="mb primary" onClick={edit}>발표 순서 편집</button>
  </section>

  const index = talks.findIndex(talk => talk.presenterId === progress.presenterId)
  const name = (id: string) => lab.members.find(member => member.userId === id)?.name ?? '이전 구성원'
  const next = talks[index + 1]
  const save = (presentation: PresentationProgress) => update({ presentation })
  const jump = (id: string) => save(moveToPresenter(progress, id, Date.now()))
  return <section className="meet-card seminar-stage" ref={stage} aria-label="세미나 발표">
    <aside className="stage-controls">
      <div className="stage-speakers">
        <label>현재 발표자 · {index + 1} / {talks.length}
          <select aria-label="현재 발표자" value={progress.presenterId} onChange={e => jump(e.target.value)}>
            {talks.map(talk => <option key={talk.presenterId} value={talk.presenterId}>{name(talk.presenterId)}</option>)}
          </select>
        </label>
        <p aria-live="polite">다음 발표자 <b>{next ? name(next.presenterId) : '없음'}</b></p>
        <div className="meet-actions">
          <button className="mb plain" disabled={index === 0} onClick={() => jump(talks[index - 1].presenterId)}>
            <Icon name="chevronLeft" size={14}/>이전 발표
          </button>
          <button className="mb primary" disabled={!next} onClick={() => jump(next.presenterId)}>
            다음 발표<Icon name="chevronRight" size={14}/>
          </button>
        </div>
      </div>
      <SpeakerTimer progress={progress} save={save}/>
      <div className="stage-actions">
        <button className="mb plain" onClick={edit}>발표 순서 편집</button>
        <button className="mb" onClick={() => void toggleFullscreen()}>
          {fullscreen ? '전체 화면 종료' : '발표 전체 화면'}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </aside>
    <TalkMaterials key={progress.presenterId} talk={talks[index]} materials={materials} preview={preview} download={download}/>
  </section>
}
