import type { Lab, Member } from './accounts'

export default function MemberTab({ lab, member, invite }: { lab: Lab; member: Member; invite: () => void }) {
  const manager = member.role !== '구성원'
  const members = [member, ...lab.members.filter(person => person.userId !== member.userId)]

  return <>
    <p>현재 접속 정보는 이 PC의 로그인 상태를 기준으로 표시됩니다.</p>
    {members.map(person => <div key={person.userId} className="summary-line">
      <span className="avatar">{person.name.slice(0,1)}</span><strong>{person.name}</strong>
      <small>{person.position || person.role}{person.userId === member.userId ? ' · 나' : ''}</small>
    </div>)}
    {manager && <button className="button dark" onClick={invite}>구성원 초대</button>}
  </>
}
