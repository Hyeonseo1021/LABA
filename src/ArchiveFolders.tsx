import { useState } from 'react'
import type { FormEvent } from 'react'
import type { ArchiveMember, Folder, FolderInput, FolderStatus, Study } from './archive'
import { Dialog } from './AccountUI'
import addFolder from './assets/archive/FolderPlus.svg'

export const statusLabels = { planned: '예정', active: '진행 중', done: '완료' }
export type EditFolder = { parent?: Folder; current?: Folder | Study; year: number }

type Props = EditFolder & {
  members: ArchiveMember[]
  studies: Study[]
  count: (id: string) => number
  me: string
  close: () => void
  saving: boolean
  save: (fields: FolderInput, fail: (message: string) => void) => void
}

export function FolderEditor({ parent, current, year, members, studies, count, me, close, save, saving }: Props) {
  const options = members.filter((m) => !parent || parent.participants.includes(m.userId))
  const defaultLead = options.some((m) => m.userId === me) ? me : (parent?.leadId ?? '')
  const [lead, setLead] = useState(current?.leadId || defaultLead)
  const [people, setPeople] = useState(current?.participants ?? [lead])
  const [search, setSearch] = useState('')
  const [expanded, expand] = useState(false)
  const [error, fail] = useState('')
  const kind = parent ? '연구' : '사업'
  const role = parent ? '담당자' : '책임자'
  const selected = options.filter((m) => people.includes(m.userId))

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const title = String(data.get('title')).trim()
    const starts = String(data.get('starts') || '') || null
    const ends = String(data.get('ends') || '') || null
    if (!title) return fail(kind + '명을 입력해 주세요.')
    if (starts && ends && starts > ends) return fail('종료일은 시작일보다 빠를 수 없습니다.')
    if (!selected.some((m) => m.userId === lead)) return fail(role + '를 선택해 주세요.')
    const duplicate =
      parent && studies.find((s) => s.projectId === parent.id && s.id !== current?.id && s.research === title)
    if (duplicate)
      return fail(
        '같은 위치에 동일한 이름의 연구가 있습니다. 기존 폴더 · ' + title + ' · 자료 ' + count(duplicate.id) + '개'
      )
    save(
      {
        id: current?.id ?? null,
        projectId: parent?.id,
        title,
        year: parent?.year ?? Number(data.get('year')),
        status: data.get('status') as FolderStatus,
        starts,
        ends,
        leadId: lead,
        participants: selected.map((m) => m.userId),
      },
      fail
    )
  }

  return (
    <Dialog
      title={current ? kind + ' 관리' : '새 ' + kind + ' 추가'}
      close={() => {
        if (!saving) close()
      }}
    >
      <form className={'folder-form workspace-form ' + (parent ? 'study-form' : '')} onSubmit={submit}>
        {parent && (
          <div className="folder-path">
            상위 경로 <b>{parent.year}년</b>선택 사업 <b>{parent.project}</b>
          </div>
        )}
        <div className={parent ? '' : 'folder-name'}>
          <label className="field">
            {kind}명 *
            <input
              name="title"
              autoFocus
              required
              maxLength={80}
              placeholder={kind + '명을 입력하세요'}
              defaultValue={current && ('research' in current ? current.research : current.project)}
            />
          </label>
          {!parent && (
            <label className="field">
              소속 연도 *<input name="year" type="number" min={1900} max={9999} required defaultValue={year} />
            </label>
          )}
        </div>
        {parent && <small>같은 위치에서 구별할 수 있는 이름을 입력해 주세요.</small>}
        <div className="folder-dates">
          <label className="field">
            시작일{!parent && ' *'}
            <input
              name="starts"
              type="date"
              required={!parent}
              defaultValue={current ? (current.starts ?? '') : (parent?.starts ?? '')}
            />
          </label>
          <label className="field">
            종료일{!parent && ' *'}
            <input
              name="ends"
              type="date"
              required={!parent}
              defaultValue={current ? (current.ends ?? '') : (parent?.ends ?? '')}
            />
          </label>
          <label className="field">
            진행 상태
            <select name="status" defaultValue={current?.status ?? parent?.status ?? 'planned'}>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="people-picker">
          <label className="field">
            {parent ? '참여자 · 담당자' : '참여 멤버 · 책임자'}
            <input
              aria-expanded={expanded}
              aria-controls="people-options"
              role="combobox"
              value={search}
              placeholder={parent ? '선택한 사업의 멤버 중에서 검색' : '이름으로 랩 멤버 검색'}
              onFocus={() => expand(true)}
              onClick={() => expand(true)}
              onChange={(e) => {
                setSearch(e.target.value)
                expand(true)
              }}
            />
          </label>
          <div className="people-tags">
            {selected.map((m) => (
              <button
                key={m.userId}
                type="button"
                disabled={lead === m.userId}
                onClick={() => setPeople(people.filter((id) => id !== m.userId))}
              >
                {m.name}
                {m.userId === me && ' (나)'}
                {lead === m.userId ? ' · ' + role : '　×'}
              </button>
            ))}
            <small>{selected.length}명 선택</small>
            <button type="button" className="text-button" onClick={() => expand(!expanded)}>
              {expanded ? '접기' : '멤버 선택'}
            </button>
          </div>
          {expanded && (
            <div id="people-options">
              {options
                .filter((m) => m.name.includes(search.trim()))
                .map((m) => (
                  <div key={m.userId}>
                    <label>
                      <input
                        type="checkbox"
                        checked={people.includes(m.userId)}
                        disabled={lead === m.userId}
                        onChange={(e) =>
                          setPeople(e.target.checked ? [...people, m.userId] : people.filter((id) => id !== m.userId))
                        }
                      />
                      {m.name}
                      {m.userId === me && ' (나)'}
                    </label>
                    <button
                      type="button"
                      className="text-button"
                      disabled={lead === m.userId}
                      onClick={() => {
                        setLead(m.userId)
                        if (!people.includes(m.userId)) setPeople([...people, m.userId])
                      }}
                    >
                      {role}
                      {lead !== m.userId && ' 지정'}
                    </button>
                  </div>
                ))}
              {!options.some((m) => m.name.includes(search.trim())) && <p>일치하는 멤버가 없습니다.</p>}
            </div>
          )}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" className="button" disabled={saving} onClick={close}>
            취소
          </button>
          <button className="button dark" disabled={saving}>
            {!current && <img src={addFolder} alt="" />}
            {saving ? '저장 중…' : current ? '변경 저장' : '추가'}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}
