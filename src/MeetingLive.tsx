import { useEffect, useMemo, useRef, useState } from 'react'
import type { ArchiveItem, SeminarTalk } from './data'
import type { SessionProps } from './MeetingUI'
import { Go, MeetingDialog, MeetingForm, MeetingHeader, Transcript } from './MeetingUI'
import { MeetingTasks } from './MeetingTasks'
import { taskDirectory } from './taskFilters'
import { dateText, filterMaterials, meetingMaterials, meetingTasks, names, newDraft, participants, references, when } from './meetingRecords'
import { parseMeetingProposal } from './meetingProposal'
import { SeminarStage } from './SeminarStage'
import { SeminarPlan } from './SeminarPlan'
import { reconcilePresentation, toggleTimer } from './seminarProgress'
import { MeetingReferences } from './MeetingReferences'
import type { MeetingResources } from './MeetingSetup'

type Tab = '실시간 회의록' | '참고자료' | '후속 업무' | '다음 회의'
type Popup = 'choices' | 'previous' | 'end' | 'draft' | 'order'
type Props = SessionProps & MeetingResources & {
  readonly download: (item: ArchiveItem) => Promise<void>
  readonly preview: (item: ArchiveItem) => Promise<Blob>
}

function PresentationOrder({ record, update, lab, materials, close }: SessionProps & {
  readonly materials: readonly ArchiveItem[]; readonly close: () => void
}) {
  const [talks, setTalks] = useState<readonly SeminarTalk[]>(record.event.talks ?? [])
  return <MeetingDialog title="발표 순서 편집" close={close} cancel="취소" submit={() => {
    const presentation = reconcilePresentation(record.presentation, talks)
    if (update({ event: { ...record.event, talks }, presentation })) close()
  }} actions={<button className="mb primary">순서 저장</button>}>
    <SeminarPlan presenters={participants(record.event, lab)} talks={talks} onChange={setTalks} materials={materials}/>
  </MeetingDialog>
}

export default function MeetingLive(props: Props) {
  const { record, userId, lab, update, items, download, previous } = props
  const { event, notes, paused, draft } = record
  const [tab, select] = useState<Tab>('실시간 회의록')
  const [popup, show] = useState<Popup>()
  const [body, write] = useState('')
  const [author, setAuthor] = useState(userId)
  const [search, setSearch] = useState({ query: '', results: false })
  const [presenting, present] = useState(false)
  const [question, ask] = useState('')
  const [chat, setChat] = useState<{ question: string; reply: string; error?: boolean }[]>([])
  const log = useRef<HTMLDivElement>(null)
  const conversation = useRef<HTMLDivElement>(null)
  const choices = participants(event, lab)
  const me = lab.members.find(p => p.userId === userId)
  if (me && !choices.includes(me)) choices.push(me)
  const materials = useMemo(() => meetingMaterials(items, userId, event), [items, userId, event])
  const allowed = useMemo(() => references(materials, userId, ''), [materials, userId])
  const found = useMemo(() => filterMaterials(allowed, search.query), [allowed, search.query])
  const next = draft ?? newDraft(record, userId)
  const year = next.day.slice(0, 4) === event.day.slice(0, 4) ? '' : next.day.slice(0, 4) + '년 '
  const prompts = ['연구 자료 찾아줘', year + dateText(next.day) + ' ' + next.time + '에 다시 만나요', '이번 회의의 할 일을 정리해줘']
  const tabs: Tab[] = ['실시간 회의록', '참고자료', '후속 업무']
  if (draft) tabs.push('다음 회의')
  const close = () => show(undefined)
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [notes, tab, presenting])
  useEffect(() => {
    if (conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight
  }, [chat, presenting])
  function withPendingNote() {
    if (!body.trim()) return notes
    const note = { author: choices.find(p => p.userId === author)?.name ?? me?.name ?? '발언자 미정',
      body: body.trim(), elapsed: Math.max(0, Math.floor((Date.now() - record.started) / 1000)) }
    return [...notes, note]
  }
  function addNote() {
    if (!paused && body.trim() && update({ notes: withPendingNote() })) write('')
  }
  function respond(value: string) {
    const text = value.trim()
    if (!text) return
    let reply: string
    close()
    const fileRequest = /\s*(관련\s*)?자료(를)?\s*(찾아줘|검색해줘|보여줘)?[.!?]?$/
    const findFiles = fileRequest.test(text)
    if (!findFiles && /할\s*일|후속\s*업무|담당자/.test(text)) {
      const tasks = meetingTasks(record)
      reply = tasks.length ? '후속 업무 ' + tasks.length + '건 중 ' + tasks.filter(task => !task.done).length + '건이 남았어요.' :
        '후속 업무를 입력하면 회의록에 함께 저장돼요.'
      select('후속 업무')
    } else if (!findFiles && /다음\s*(회의|세미나|미팅)|일정|다시\s*만|예약|^(?:\d+년\s*)?\d+월\s*\d+일\s*(오전|오후|\d+시|\d+:)/.test(text)) {
      const requested = parseMeetingProposal(text, event.day)
      if (requested && 'error' in requested) {
        setChat([...chat, { question: text, reply: requested.error, error: true }])
        return
      }
      if (!update({ draft: { ...next, ...requested } })) return
      select('다음 회의')
      reply = '다음 회의 초안을 열었어요. 날짜와 시간을 확인하고 회의 종료 후 예약하세요.'
    } else {
      const keyword = text === prompts[0] ? '' : text.replace(fileRequest, '').trim()
      setSearch({ query: keyword, results: !!keyword })
      select('참고자료')
      const count = filterMaterials(allowed, keyword).length
      reply = count ? '참고자료에서 검색 결과 ' + count + '개를 확인하세요.' : '검색 가능한 자료가 없어요. 다른 검색어나 자료의 검색 허용 설정을 확인하세요.'
    }
    setChat([...chat, { question: text, reply }])
    ask('')
  }

  return <>
    <MeetingHeader {...props}>
      {previous && <button className="mb plain" onClick={() => show('previous')}>이전 회의록</button>}
      {event.kind === '세미나' && <button className="mb primary" onClick={() => {
        if (!presenting && !record.presentation && event.talks?.length &&
          !update({ presentation: reconcilePresentation(undefined, event.talks) })) return
        present(!presenting)
      }}>{presenting ? '회의로 돌아가기' : '발표 모드'}</button>}
      <button className="mb plain" onClick={() => show('end')}>회의 종료</button>
    </MeetingHeader>
    {presenting ? <SeminarStage {...props} materials={materials} edit={() => show('order')}/> :
    <div className="meet-grid live">
      <section className="meet-card meet-assistant">
        <header><Go mode="live"/><h2>GO 어시스턴트</h2></header>
        <div ref={conversation} className="meet-scroll meet-chat" aria-live="polite">
          <b>GO</b>
          <p>자료를 찾거나 다음 회의 일정을 정해 보세요.<br/>발언은 실시간 회의록에 직접 입력하세요.</p>
          {chat.map((pair, i) => <div key={i}>
            <strong>{pair.question}</strong><b>GO</b><p role={pair.error ? 'alert' : undefined}>{pair.reply}</p>
          </div>)}
        </div>
        <div className="meet-actions">{prompts.slice(0, 2).map(prompt => <button className="mb" key={prompt} onClick={() => respond(prompt)}>{prompt}</button>)}</div>
        <form className="meet-question" onSubmit={e => { e.preventDefault(); respond(question) }}>
          <input aria-label="GO에게 물어보기" placeholder="GO에게 물어보기" value={question} maxLength={300} onChange={e => ask(e.target.value)}/>
          {question.trim() ? <button className="meet-link">보내기</button> :
            <button type="button" className="meet-link" onClick={() => show('choices')}>질문 선택</button>}
        </form>
      </section>
      <section className="meet-card meet-notes">
        <div className="meet-tabs">{tabs
          .map(value => <button key={value} aria-pressed={value === tab} onClick={() => select(value)}>{value}</button>)}</div>
        {tab === '실시간 회의록' ? <>
          <div className="meet-scroll" ref={log}><Transcript notes={notes}/></div>
          <form className="meet-note-form" onSubmit={e => { e.preventDefault(); addNote() }}>
            <textarea aria-label="발언 내용" placeholder={paused ? '기록을 일시정지했어요.' : '발언을 직접 입력하세요.'}
              rows={2} disabled={paused} maxLength={4000} value={body} onChange={e => write(e.target.value)}/>
            <div className="meet-actions">
              <select aria-label="발언자" value={author} onChange={e => setAuthor(e.target.value)}>
                {choices.map(p => <option key={p.userId} value={p.userId}>{p.name}</option>)}
              </select>
              <button className="mb primary" disabled={paused || !body.trim()}>기록 추가</button>
              <button type="button" className="mb" onClick={() => update({ paused: !paused })}>{paused ? '기록 재개' : '기록 일시정지'}</button>
            </div>
          </form>
        </> : tab === '참고자료' ? <MeetingReferences scope={event.research || lab.name}
          all={allowed} matches={found} search={search} change={setSearch} download={download}/> :
        tab === '후속 업무' ? <div className="meet-scroll"><MeetingTasks {...props}/></div> :
        draft && <div className="meet-scroll meet-refs">
          <h2>다음 회의 초안</h2><p>종료 후 체크리스트에서 예약을 확정하세요.</p>
          {[['회의 이름', draft.title], ['일시', when(draft)], ['참여자', names(draft, lab)], ['관련 연구', draft.research || '선택 안 함']].map(([label, value]) =>
            <button className="meet-value" key={label} onClick={() => show('draft')}><span><small>{label}</small>{value}</span>변경</button>)}
          <b>초안은 종료 체크리스트에 이어져요.</b>
        </div>}
      </section>
    </div>}
    {popup === 'order' && <PresentationOrder {...props} materials={materials} close={close}/>}
    {popup === 'choices' && <MeetingDialog title="GO에게 질문하기" hint="현재 회의에 필요한 내용을 선택하세요." close={close}>
      {prompts.map(prompt => <button type="button" key={prompt} className="mb plain" onClick={() => respond(prompt)}>{prompt}</button>)}
    </MeetingDialog>}
    {popup === 'previous' && previous && <MeetingDialog title="이전 회의록" close={close}
      hint={previous.event.day.slice(0, 4) + '년 ' + when(previous.event)}>
      <h3>{previous.event.title}</h3>
      <div className="meeting-previous"><b>결정 사항</b><p>{previous.decision || '기록된 결정 사항이 없어요.'}</p></div>
      <div className="meeting-previous"><b>후속 업무</b>
        {taskDirectory(lab.members, meetingTasks(previous)).rows.map(({ task, index, label }) => <p key={index}>{task.title}
          <small>{task.done ? '완료' : '미완료'} · 담당자 {label} · 기한 {task.due || '미정'}</small>
        </p>)}
        {!meetingTasks(previous).length && <p>등록된 후속 업무가 없어요.</p>}
      </div>
    </MeetingDialog>}
    {popup === 'draft' && <MeetingForm mode="draft" initial={next} userId={userId} lab={lab} close={close}
      projects={props.projects} items={items}
      commit={draft => { if (update({ draft })) close() }}/>}
    {popup === 'end' && <MeetingDialog title="회의를 마칠까요?" close={close} cancel="계속 진행"
      hint={body.trim() ? '입력 중인 발언도 함께 저장한 뒤 회의록을 검토합니다.' : '기록을 마친 뒤 회의록과 이름을 확인하고 다음 회의 일정을 정리해요.'}
      actions={<button className="mb primary" type="button" onClick={() => {
        const progress = record.presentation
        update({ stage: 'review', notes: withPendingNote(),
          presentation: progress?.startedAt !== undefined ? toggleTimer(progress, Date.now()) : progress })
      }}>종료하고 점검하기</button>}/>}
  </>
}
