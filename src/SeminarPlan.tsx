import type { ArchiveItem, SeminarTalk } from './data'
import Icon from './Icons'
import './seminarPlan.css'

type Props = {
  readonly talks: readonly SeminarTalk[]
  readonly onChange: (next: readonly SeminarTalk[]) => void
  readonly presenters: readonly { readonly userId: string; readonly name: string }[]
  readonly materials: readonly ArchiveItem[]
}

export function SeminarPlan({ talks, onChange, presenters, materials }: Props) {
  const available = presenters.filter(person => !talks.some(talk => talk.presenterId === person.userId))
  const files = new Map(materials.map(file => [file.id, file]))

  function move(index: number, step: -1 | 1) {
    const next = [...talks]
    const [talk] = next.splice(index, 1)
    next.splice(index + step, 0, talk)
    onChange(next)
  }

  function link(index: number, materialIds: readonly string[]) {
    onChange(talks.map((talk, i) => i === index ? { ...talk, materialIds } : talk))
  }

  return <section className="seminar-plan" aria-label="발표 순서와 자료">
    <header>
      <strong>발표 순서 <span aria-live="polite">{talks.length}명</span></strong>
      <select aria-label="발표자 추가" disabled={!available.length} value="" onChange={e => {
        const presenterId = e.target.value
        if (available.some(person => person.userId === presenterId)) onChange([...talks, { presenterId, materialIds: [] }])
      }}>
        <option value="" disabled>{available.length ? '발표자 추가' : presenters.length ? '모두 추가됨' : '참여자 없음'}</option>
        {available.map(person => <option key={person.userId} value={person.userId}>{person.name}</option>)}
      </select>
    </header>
    {!talks.length && <small>참여자 중 발표할 사람을 순서대로 추가하세요.</small>}
    {talks.length > 0 && <ol>{talks.map(({ presenterId, materialIds }, index) => {
      const person = presenters.find(p => p.userId === presenterId)
      const name = person?.name ?? '미참여'
      const choices = materials.filter(file => !materialIds.includes(file.id))
      return <li key={presenterId}>
        <div className="seminar-presenter">
          <b>{index + 1}</b>
          <strong>{person?.name ?? '참여자 명단에 없는 발표자'}</strong>
          <button type="button" title="위로 이동" aria-label={name + ' 위로 이동'} disabled={!index}
            onClick={() => move(index, -1)}><Icon name="chevronDown" className="seminar-up"/></button>
          <button type="button" title="아래로 이동" aria-label={name + ' 아래로 이동'} disabled={index === talks.length - 1}
            onClick={() => move(index, 1)}><Icon name="chevronDown"/></button>
          <button type="button" title="발표자 제외" aria-label={name + ' 발표자 제외'}
            onClick={() => onChange(talks.filter((_, i) => i !== index))}><Icon name="close" size={16}/></button>
        </div>
        {materialIds.map(id => {
          const file = files.get(id)
          const label = file?.name ?? '이용할 수 없는 자료'
          return <div className="seminar-file" key={id}>
            <Icon name={file ? 'file' : 'info'} size={16}/>
            <span>{label}</span>
            <button type="button" title="연결 해제" aria-label={name + ' ' + label + ' 연결 해제'}
              onClick={() => link(index, materialIds.filter(value => value !== id))}><Icon name="close" size={14}/></button>
          </div>
        })}
        {person && <select aria-label={name + ' 발표 자료 연결'} disabled={!choices.length} value="" onChange={e => {
          const id = e.target.value
          if (choices.some(file => file.id === id)) link(index, [...materialIds, id])
        }}>
          <option value="" disabled>{choices.length ? '발표 자료 연결' : materials.length ? '모든 자료 연결됨' : '연결할 자료 없음'}</option>
          {choices.map(file => <option key={file.id} value={file.id}>
            {[file.name, file.research, file.project].filter(Boolean).join(' · ')}
          </option>)}
        </select>}
      </li>
    })}</ol>}
  </section>
}
