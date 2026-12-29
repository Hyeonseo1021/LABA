import { useState } from 'react'
import { Dialog, LabCards, Link, ProfileFields, profileValues } from './AccountUI'
import { activeUser } from './accounts'
import { saveProfile } from './server'
import type { Account, Space } from './accounts'
import type { Actions } from './Laba'

export type WorkspaceProps = {
  user: Account
  space: Space
  spaces: Space[]
  actions: Actions
  notice?: string
  accountError: string
}

export function SwitchLab({ space, spaces, actions, accountError, close }: WorkspaceProps & { close: () => void }) {
  const [selected, setSelected] = useState(space.lab.id)
  const target = spaces.find(s => s.lab.id === selected)!
  const switching = selected !== space.lab.id
  return <Dialog title="연구실 전환" close={close}>
    <p>참여 중인 연구실을 선택하세요.</p>
    <LabCards spaces={spaces} current={space.lab.id} selected={selected} onSelect={setSelected}/>
    <div className="switch-links">
      <Link onClick={() => actions.go({ page: 'join' })}>초대 코드 입력하기</Link>
      <Link onClick={() => actions.go({ page: 'create' })}>새 연구실 만들기</Link>
    </div>
    <p>전환하면 선택한 연구실의 자료만 표시됩니다.</p>
    {accountError && <div role="alert" className="entry-error">{accountError}</div>}
    <div className="switch-actions">
      <button className="button" onClick={close}>취소</button>
      <button className="button dark" disabled={!switching} onClick={() => actions.open(selected)}>
        {switching ? target.lab.name + '(으)로 전환' : '연구실 전환'}
      </button>
    </div>
  </Dialog>
}

export function Settings({ space, user, actions, accountError, switchLab }: WorkspaceProps & { switchLab: () => void }) {
  const { lab, member } = space
  const [tab, setTab] = useState<'내 프로필' | '앱 설정'>('내 프로필')
  const [saved, setSaved] = useState(false)
  return <section className="workspace settings-view">
    <h1>{tab}</h1>
    <div className="settings-tabs">
      {(['내 프로필', '앱 설정'] as const).map(t => <button key={t} aria-pressed={tab === t}
        className={'button' + (tab === t ? ' dark' : '')} onClick={() => { setTab(t); setSaved(false) }}>{t}</button>)}
    </div>
    <div className="settings-grid">
      <form className="card settings-card" onChange={() => setSaved(false)} onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        if (tab === '내 프로필') void actions.run(async () => {
          await saveProfile(lab.id, profileValues(form))
          return { page: 'archive', labId: lab.id }
        }).then(setSaved)
        else setSaved(actions.change(next => {
          activeUser(next).chooseOnStart = form.has('choose')
          return { page: 'archive', labId: lab.id }
        }))
      }}>
        {tab === '내 프로필' ? <>
          <h2>연구실 프로필</h2>
          <p>표시 이름과 소속 정보는 {lab.name} 구성원에게 보입니다.</p>
          <ProfileFields member={member} editing/>
          <p>이름과 소속 정보는 언제든 수정할 수 있습니다.</p>
        </> : <>
          <h2>앱 시작</h2>
          <label className="start-choice">
            <span><strong>시작할 때 연구실 선택</strong>
              <small>연구실이 두 곳 이상일 때 적용됩니다. 꺼두면 마지막으로 사용한 연구실을 바로 엽니다.</small>
            </span>
            <input type="checkbox" name="choose" defaultChecked={user.chooseOnStart} />
          </label>
        </>}
        <button className="button dark">{tab === '내 프로필' ? '변경사항 저장' : '설정 저장'}</button>
        {accountError ? <div role="alert" className="entry-error">{accountError}</div> : saved && <p role="status">저장했습니다.</p>}
      </form>
      <div className="card settings-card">
        <h2>계정 정보</h2>
        <p>계정과 연구실 권한을 확인합니다.</p>
        <label>이메일<input readOnly value={user.email}/></label>
        <label>현재 연구실<input readOnly value={lab.name}/></label>
        <Link onClick={switchLab}>연구실 전환하기</Link>
        <label>권한<input readOnly value={member.role}/></label>
        {member.role !== '구성원' && <Link onClick={() => actions.go({ page: 'invite', labId: lab.id, existing: true })}>구성원 초대하기</Link>}
        <button className="button" onClick={actions.logout}>로그아웃</button>
      </div>
    </div>
  </section>
}
