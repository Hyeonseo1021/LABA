import { useState } from 'react'
import type { FormEvent } from 'react'
import { Dialog } from './AccountUI'
import type { RegisteredRobot, Space } from './accounts'
import Icon from './Icons'
import { canManageRobot, robotLimits } from './robot'
import type { RobotAction } from './robot'
import device from './assets/robot/device.svg'
import ring from './assets/robot/ring.svg'

export function RobotMark() {
  return <div className="robot-mark">
    <img className="robot-ring" src={ring} alt=""/>
    <span><img src={device} alt=""/></span>
  </div>
}

export type RegistrationProps = {
  space: Space
  saveRegistration: (action: RobotAction, onError: (message: string) => void) => boolean
}

type RobotPanelProps = RegistrationProps & { close: () => void }

export function RobotPicker({ space, saveRegistration, close, selected }: RobotPanelProps & { selected: RegisteredRobot }) {
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const robots = space.lab.robots ?? []
  const matches = robots.filter(robot => [robot.name, robot.id, robot.location].some(
    value => value.toLowerCase().includes(query.trim().toLowerCase())))
  return <Dialog title="로봇 선택" close={close}>
    <p>{space.lab.name}에 등록된 로봇 {robots.length}대 중 관리할 기기를 선택하세요.</p>
    {robots.length > 5 && <div className="search-field">
      <Icon name="search" size={18}/>
      <input type="search" aria-label="로봇 검색" value={query} onChange={e => setQuery(e.target.value)}
        placeholder="로봇 이름, 기기 ID, 설치 위치 검색"/>
    </div>}
    <div className="robot-list">
      {matches.map(robot => <button key={robot.id} aria-pressed={robot.id === selected.id} onClick={() => {
        if (robot.id === selected.id || saveRegistration({ type: 'select', id: robot.id }, setError)) close()
      }}>
        <Icon name="robot" size={22}/>
        <span><strong>{robot.name}</strong><small>{robot.id}{robot.location && ' · ' + robot.location}</small></span>
        {robot.id === selected.id && <Icon name="check" size={18}/>}
      </button>)}
      {!matches.length && <p>검색 결과가 없어요.</p>}
    </div>
    {error && <div className="entry-error" role="alert">{error}</div>}
  </Dialog>
}

export function RobotRegistration({ space: { lab, member }, saveRegistration, close, robot }: RobotPanelProps & { robot?: RegisteredRobot }) {
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState('')
  const count = lab.robots?.length ?? 0
  const allowed = canManageRobot(member.role)

  function save(action: RobotAction) {
    if (saveRegistration(action, setError)) close()
  }

  function cancelRemoval() {
    setError('')
    setRemoving(false)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const field = (key: keyof RegisteredRobot) => String(form.get(key) ?? '')
    const draft = { id: field('id'), name: field('name'), location: field('location'), model: field('model') }
    save(robot ? { type: 'edit', id: robot.id, robot: draft } : { type: 'add', robot: draft })
  }

  return <section className="robot-registration robot-card" aria-label="로봇 등록 정보">
    <div className="robot-intro">
      <RobotMark/>
      <span title={lab.name}>{lab.name}</span>
      <h2 title={robot?.name}>{robot?.name ?? (count ? '등록된 로봇 ' + count + '대' : '등록된 로봇이 없어요')}</h2>
      {robot && <span title={robot.id}>{robot.id}</span>}
      <p>{allowed ? '같은 연구실 구성원도 이 PC에서 기기 정보를 볼 수 있어요.'
        : '연구실 대표자나 관리자에게 로봇 등록을 요청해 주세요.'}</p>
    </div>
    {allowed && <form className="robot-form" onSubmit={submit} onChange={() => setError('')}>
      <h2>{robot ? '로봇 정보 수정' : count ? '로봇 추가' : '로봇 등록'}</h2>
      <div className="robot-fields">
        <label className="field">기기 ID
          <input name="id" required maxLength={robotLimits.id} defaultValue={robot?.id}
            autoComplete="off" spellCheck={false} placeholder="기기에 표시된 ID를 입력하세요"/>
        </label>
        <label className="field">로봇 이름
          <input name="name" required maxLength={robotLimits.name} defaultValue={robot?.name}
            placeholder="연구실에서 사용할 이름을 입력하세요"/>
        </label>
        <label className="field"><span>설치 위치 <small>선택</small></span>
          <input name="location" maxLength={robotLimits.location} defaultValue={robot?.location} placeholder="예) 회의실"/>
        </label>
        <label className="field"><span>모델명 <small>선택</small></span>
          <input name="model" maxLength={robotLimits.model} defaultValue={robot?.model} placeholder="모델명 입력"/>
        </label>
      </div>
      <p className="robot-local"><Icon name="info" size={16}/>이 PC에 기기 정보만 저장돼요. 실제 로봇 연결은 아직 지원하지 않아요.</p>
      {error && !removing && <div className="entry-error" role="alert">{error}</div>}
      <div className="robot-form-actions">
        {robot && <button type="button" className="robot-remove" onClick={() => { setError(''); setRemoving(true) }}>등록 해제</button>}
        {count > 0 && <button type="button" className="button" onClick={close}>취소</button>}
        <button className="button primary" type="submit">{robot ? '변경사항 저장' : '로봇 등록하기'}</button>
      </div>
    </form>}
    {removing && robot && <Dialog title="로봇 등록 해제" close={cancelRemoval}>
      <p><strong>{lab.name}</strong>에서 <strong>{robot.name} ({robot.id})</strong>의 등록 정보를 삭제할까요?
        이 기기는 모든 구성원의 로봇 목록에서 사라져요.</p>
      {error && <div className="entry-error" role="alert">{error}</div>}
      <div className="switch-actions">
        <button className="button" onClick={cancelRemoval}>취소</button>
        <button className="button danger" onClick={() => save({ type: 'remove', id: robot.id })}>등록 해제</button>
      </div>
    </Dialog>}
  </section>
}
