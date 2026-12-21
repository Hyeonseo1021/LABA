import { useEffect, useState } from 'react'
import { Dialog } from './AccountUI'
import Icon from './Icons'
import { formatDate } from './data'
import type { ArchiveItem } from './data'
import { references } from './meetingRecords'
import { canManageRobot, currentRobot, isConnected, previewDevice, previewResponse, previewStatus, requestChange, robotStatus, scenarios, volumes } from './robot'
import type { Change, Preferences, RobotState, Scenario } from './robot'
import type { RegisteredRobot } from './accounts'
import { RobotMark, RobotPicker, RobotRegistration } from './RobotRegistration'
import type { RegistrationProps } from './RobotRegistration'
import connectedIcon from './assets/robot/connected.svg'
import offlineIcon from './assets/robot/offline.svg'
import meeting from './assets/robot/meeting.svg'
import meetingActive from './assets/robot/meeting-active.svg'
import assistant from './assets/robot/assistant.svg'
import assistantActive from './assets/robot/assistant-active.svg'
import selected from './assets/robot/selected.svg'
import unselected from './assets/robot/unselected.svg'
import knob from './assets/robot/knob.svg'
import './robot.css'

type Materials = {
  items: ArchiveItem[]
  userId: string
  openItem: (item: ArchiveItem) => void
  openArchive: () => void
}

function MaterialsDialog({ items, userId, openItem, openArchive, close }: Materials & { close: () => void }) {
  const [query, setQuery] = useState('')
  const allowed = references(items, userId, query)
  return <Dialog title="AI 검색 허용 자료" close={close}>
    <p>현재 계정에서 검색할 수 있는 자료예요. 외부 AI 서비스로 전송되지 않습니다.</p>
    <div className="search-field">
      <Icon name="search" size={18}/>
      <input type="search" aria-label="허용 자료 검색" placeholder="파일명·연구명·키워드 검색"
        value={query} onChange={e => setQuery(e.target.value)}/>
    </div>
    <div className="robot-materials">
      {allowed.length ? allowed.map(item => <button key={item.id} onClick={() => openItem(item)}>
        <Icon name={item.source === 'link' ? 'link' : item.source === 'nas' ? 'folder' : 'file'}/>
        <span title={item.name}>{item.name}</span><small>{formatDate(item.createdAt)}</small>
      </button>) : <p>{query.trim() ? '검색 결과가 없어요.' : '검색을 허용한 자료가 없습니다.'}</p>}
    </div>
    <button className="button" onClick={openArchive}>연구 아카이브 열기 <Icon name="chevronRight" size={15}/></button>
  </Dialog>
}

const modes = [
  { key: 'meeting', title: '회의 모드', detail: '회의 내용을 기록하고 결정 사항과 할 일을 정리해요.', icon: meeting, active: meetingActive },
  { key: 'assistant', title: '비서 모드', detail: '연구실 일정을 안내하고 연구 자료 관련 질문에 답해요.', icon: assistant, active: assistantActive },
] as const

function playModeTone(volume: Preferences['volume']) {
  const audio = new AudioContext()
  const tone = audio.createOscillator()
  const gain = audio.createGain()
  tone.frequency.value = 660
  gain.gain.setValueAtTime({ 작게: 0.02, 보통: 0.05, 크게: 0.09 }[volume], audio.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.24)
  tone.connect(gain).connect(audio.destination)
  tone.onended = () => { void audio.close() }
  tone.start()
  tone.stop(audio.currentTime + 0.25)
}

function DeviceSummary({ state, labName, info }: { state: RobotState | null; labName: string; info: RegisteredRobot }) {
  const { connected, power, charge, batteryLabel } = robotStatus(state)
  return <section className="robot-summary robot-card" aria-label="로봇 상태">
    <div className="robot-identity">
      <RobotMark/>
      <div>
        <small title={info.id}>{state ? previewDevice.label : info.id}</small>
        <h2 title={info.name}>{info.name}</h2>
        <p title={info.location || labName}>{info.location || labName}</p>
      </div>
    </div>
    <div className="robot-power">
      <h3>전원 상태</h3>
      <strong>{power}</strong>
      <span className={connected ? 'online' : ''}>
        <img src={connected ? connectedIcon : offlineIcon} alt=""/>{connected ? '연결됨' : '미연결'}
      </span>
    </div>
    <div className="robot-battery">
      <h3>배터리</h3>
      <div><strong>{charge === null ? '—' : charge + '%'}</strong><span>{batteryLabel}</span></div>
      <div className="robot-meter" aria-hidden="true"><div style={{ width: (charge ?? 0) + '%' }}/></div>
    </div>
  </section>
}

function DeviceInfo({ info, preview, edit }: { info: RegisteredRobot; preview: boolean; edit?: () => void }) {
  return <section className="robot-card robot-info">
    <header>
      <div><h2>기기 정보</h2>{edit && <button onClick={edit}>정보 수정</button>}</div>
      <p>{preview ? '미리보기용 로봇 정보예요.' : '이 PC에 저장된 기기 정보예요.'}</p>
    </header>
    <dl>
      <div><dt>기기 ID</dt><dd title={info.id}>{info.id}</dd></div>
      <div><dt>모델명</dt><dd title={info.model}>{info.model || '—'}</dd></div>
      <div><dt>설치 위치</dt><dd title={info.location}>{info.location || '—'}</dd></div>
      <div><dt>펌웨어 버전</dt><dd>{preview ? previewDevice.firmware : '—'}</dd></div>
    </dl>
  </section>
}

type Controls = { state: RobotState | null; change: (value: Change) => void }

function Modes({ state, change }: Controls) {
  const { connected, mode } = robotStatus(state)
  return <section className="robot-modes" aria-label="작동 모드">
    <h2>작동 모드</h2>
    <div className="robot-pair">
      {modes.map(option => {
        const active = mode === option.key
        return <button key={option.key} type="button" aria-label={option.title} aria-pressed={active}
          disabled={!connected || !!state?.pending} onClick={() => { if (!active) change({ mode: option.key }) }}>
          <span className="robot-mode-icon"><img src={active ? option.active : option.icon} alt=""/></span>
          <span><b>{option.title}</b><span>{option.detail}</span></span>
          {active || (!connected && option.key === 'assistant') ?
            <img src={active ? selected : unselected} alt=""/> : <span className="robot-radio"/>}
        </button>
      })}
    </div>
  </section>
}

function SettingsPanel({ state, change }: Controls) {
  const connected = isConnected(state)
  const locked = !connected || !!state?.pending
  const sound = state?.settings.chime
  const failed = state?.failed
  const hint = !state ? '실제 로봇 연결은 아직 지원하지 않아요.' :
    !connected ? <><span className="robot-connect-hint">연결 후 변경할 수 있어요. </span>마지막 설정을 표시해요.</> :
    state.pending ? '로봇의 응답을 기다리고 있어요.' :
    state.scenario === 'fail' ? '다음 변경은 실패로 처리돼요.' :
    '로봇이 응답하면 변경된 설정이 표시돼요.'
  return <section className="robot-card robot-settings">
    <header>
      <h2>기본 설정</h2>
      {failed ? <p role="alert">변경되지 않았어요. <button className="robot-retry"
        onClick={() => change(failed)}>다시 시도</button></p> : <p role="status">{hint}</p>}
    </header>
    <div className="robot-setting">
      <div><h3>안내 음량</h3><p>로봇이 말하는 소리의 크기</p></div>
      <div className="robot-volume" role="group" aria-label="안내 음량">
        {volumes.map(volume => <button key={volume} disabled={locked} aria-pressed={state?.settings.volume === volume}
          onClick={() => { if (volume !== state?.settings.volume) change({ volume }) }}>{volume}</button>)}
      </div>
    </div>
    <div className="robot-setting">
      <div><h3>상태 알림음</h3><p>모드가 바뀌면 소리로 알려줘요.</p></div>
      <button type="button" className="robot-switch" role="switch" aria-label="상태 알림음" aria-checked={!!sound}
        disabled={locked} onClick={() => change({ chime: !sound })}>
        {sound === undefined ? '—' : sound ? '켜짐' : '꺼짐'}
        <span><img src={knob} alt=""/></span>
      </button>
    </div>
  </section>
}

export function LabTools({ space, saveRegistration, ...materials }: Materials & RegistrationProps) {
  const [showMaterials, setShowMaterials] = useState(false)
  const [state, setState] = useState<RobotState | null>(null)
  const [editor, setEditor] = useState<'add' | 'edit' | null>(null)
  const [picking, setPicking] = useState(false)
  const robot = currentRobot(space)
  const count = space.lab.robots?.length ?? 0
  const manager = canManageRobot(space.member.role)
  const showForm = !robot || !!editor
  const info = state ? previewDevice : showForm ? null : robot

  // A preview response belongs only to the state that initiated it.
  // Switching scenarios or leaving this screen cancels the outstanding change.
  useEffect(() => {
    if (!state?.pending) return
    const timer = window.setTimeout(() => {
      const next = previewResponse(state, Date.now())
      setState(next)
      if (next.settings.mode !== state.settings.mode && next.settings.chime) playModeTone(next.settings.volume)
    }, 260)
    return () => window.clearTimeout(timer)
  }, [state])

  function change(value: Change) {
    setState(current => current && requestChange(current, value))
  }
  function preview(scenario: Scenario) {
    setState(previewStatus(state, scenario, Date.now()))
  }

  return <div className="robot-page" data-connected={isConnected(state)}>
    <header className="robot-heading">
      <h1>로봇 관리</h1>
      {!state && !showForm && (count > 1 || manager) && <div className="robot-actions">
        {count > 1 && <button className="button" aria-haspopup="dialog" onClick={() => setPicking(true)}>
          로봇 선택 ({count}대)<Icon name="chevronDown" size={15}/>
        </button>}
        {manager && <button className="button primary" onClick={() => setEditor('add')}>
          <Icon name="plus" size={15}/>로봇 추가
        </button>}
      </div>}
      <div className="robot-tools">
        <button onClick={() => setShowMaterials(true)}>AI 검색 허용 자료</button>
        {state ? <div className="robot-preview">
          <label>미리보기
            <select aria-label="미리보기 상태" value={state.scenario} onChange={e => preview(e.target.value as Scenario)}>
              {Object.entries(scenarios).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
            </select>
          </label>
          <button aria-label="미리보기 종료" onClick={() => setState(null)}>종료</button>
        </div> : <button className="robot-start" onClick={() => preview('online')}>로봇 미리보기</button>}
      </div>
      {info && <span>마지막 수신　{state ? new Date(state.receivedAt).toLocaleTimeString('ko-KR', { hourCycle: 'h23',
        hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'}</span>}
    </header>
    {showForm && <div className="robot-setup" hidden={!!state}>
      <RobotRegistration key={editor ?? 'initial'} space={space} robot={editor === 'edit' ? robot : undefined}
        saveRegistration={saveRegistration} close={() => setEditor(null)}/>
    </div>}
    {info && <>
      <DeviceSummary state={state} labName={space.lab.name} info={info}/>
      <Modes state={state} change={change}/>
      <div className="robot-pair robot-bottom">
        <SettingsPanel state={state} change={change}/>
        <DeviceInfo info={info} preview={!!state}
          edit={!state && manager ? () => setEditor('edit') : undefined}/>
      </div>
    </>}
    {picking && robot && <RobotPicker space={space} selected={robot} saveRegistration={saveRegistration} close={() => setPicking(false)}/>}
    {showMaterials && <MaterialsDialog {...materials} close={() => setShowMaterials(false)}/>}
  </div>
}
