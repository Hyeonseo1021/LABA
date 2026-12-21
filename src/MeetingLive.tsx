import { useEffect, useRef, useState } from 'react'
import type { ArchiveItem } from './data'
import type { SessionProps } from './MeetingUI'
import { Go, MeetingDialog, MeetingForm, MeetingHeader, TaskForm, TaskInfo, Transcript } from './MeetingUI'
import { dateText, names, newDraft, participants, references, when } from './meetingRecords'
import { dayKey } from './schedule'

type Tab = '실시간 회의록' | '참고자료' | '회의 만들기(다음 회의)'
type Popup = 'choices' | 'action' | 'task' | 'end' | 'draft' | ArchiveItem
type Props = SessionProps & { items: ArchiveItem[]; download: (item: ArchiveItem) => Promise<void> }

export default function MeetingLive(props: Props) {
  const { record, userId, lab, update, items, download } = props
  const { event, notes, paused, draft, task } = record
  const [tab, select] = useState<Tab>('실시간 회의록')
  const [popup, show] = useState<Popup>()
  const [body, write] = useState('')
  const [author, setAuthor] = useState(userId)
  const [query, search] = useState('')
  const [question, ask] = useState('')
  const [chat, setChat] = useState<{ question: string; reply: string }[]>([])
  const log = useRef<HTMLDivElement>(null)
  const conversation = useRef<HTMLDivElement>(null)
  const choices = participants(event, lab)
  const me = lab.members.find(p => p.userId === userId)!
  if (!choices.includes(me)) choices.push(me)
  const found = references(items, userId, query)
  const next = draft ?? newDraft(record, userId)
  const prompts = ['연구 자료 찾아줘', dateText(next.day) + ' ' + next.time + '에 다시 만나요', '이번 회의의 할 일을 정리해줘']
  const close = () => show(undefined)
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [notes, tab])
  useEffect(() => {
    if (conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight
  }, [chat])
  function withPendingNote() {
    if (!body.trim()) return notes
    const note = { author: choices.find(p => p.userId === author)?.name ?? me.name,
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
    if (/할\s*일|후속\s*업무|담당자/.test(text)) {
      reply = task ? '등록한 후속 업무를 확인하세요.' : '후속 업무를 입력하면 회의록에 함께 저장돼요.'
      show('action')
    } else if (/다음\s*회의|일정|다시\s*만|예약/.test(text)) {
      const requested = text.match(/(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*(\d{1,2})(?:시|:)(\d{1,2})?/)
      const proposal = { ...next }
      if (requested) {
        const [, month, day, period, hours, minutes] = requested
        const year = Number(event.day.slice(0, 4)) + Number(+month < Number(event.day.slice(5, 7)))
        const date = new Date(year, +month - 1, +day)
        const hour = period ? +hours % 12 + (period === '오후' ? 12 : 0) : +hours
        if (date.getMonth() + 1 === +month && date.getDate() === +day && hour < 24 && +(minutes ?? 0) < 60 &&
            (!period || (+hours >= 1 && +hours <= 12))) {
          proposal.day = dayKey(date)
          proposal.time = String(hour).padStart(2, '0') + ':' + (minutes ?? '00').padStart(2, '0')
        }
      }
      if (!update({ draft: proposal })) return
      select('회의 만들기(다음 회의)')
      reply = '다음 회의 초안을 열었어요. 날짜와 시간을 확인하고 회의 종료 후 예약하세요.'
    } else {
      const keyword = text === prompts[0] ? '' : text.replace(/\s*(관련\s*)?자료(를)?\s*(찾아줘|검색해줘|보여줘)?[.!?]?$/, '').trim()
      search(keyword)
      select('참고자료')
      const count = references(items, userId, keyword).length
      reply = count ? '참고자료에서 검색 결과 ' + count + '개를 확인하세요.' : '검색 가능한 자료가 없어요. 다른 검색어나 자료의 검색 허용 설정을 확인하세요.'
    }
    setChat([...chat, { question: text, reply }])
    ask('')
  }

  return <>
    <MeetingHeader {...props}><button className="mb plain" onClick={() => show('end')}>회의 종료</button></MeetingHeader>
    <div className="meet-grid live">
      <section className="meet-card meet-assistant">
        <header><Go mode="live"/><h2>GO 어시스턴트</h2></header>
        <div ref={conversation} className="meet-scroll meet-chat" aria-live="polite">
          <b>GO</b>
          <p>자료를 찾거나 다음 회의 일정을 정해 보세요. 발언은 실시간 회의록에 직접 입력할 수 있어요.</p>
          {chat.map((pair, i) => <div key={i}>
            <strong>{pair.question}</strong><b>GO</b><p>{pair.reply}</p>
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
        <div className="meet-tabs">{(['실시간 회의록', '참고자료', ...(draft ? ['회의 만들기(다음 회의)'] : [])] as Tab[])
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
        </> : tab === '참고자료' ? <div className="meet-scroll meet-refs">
          <h2>연구 아카이브</h2><p>{event.research || lab.name}</p>
          <input type="search" aria-label="참고자료 검색" placeholder="파일명·연구명·키워드 검색" value={query} onChange={e => search(e.target.value)}/>
          <small>검색 허용 자료 {found.length}개</small>
          {found.map(item => <button className="meet-value" key={item.id} onClick={() => show(item)}>
            <span>{item.name}<small>{item.type} · {item.project}</small></span>보기
          </button>)}
          {!found.length && <p>표시할 자료가 없어요.</p>}
        </div> : draft && <div className="meet-scroll meet-refs">
          <h2>다음 회의 초안</h2><p>종료 후 체크리스트에서 예약을 확정하세요.</p>
          {[['회의 이름', draft.title], ['일시', when(draft)], ['참여자', names(draft, lab)]].map(([label, value]) =>
            <button className="meet-value" key={label} onClick={() => show('draft')}><span><small>{label}</small>{value}</span>변경</button>)}
          <b>초안은 종료 체크리스트에 이어져요.</b>
        </div>}
      </section>
    </div>
    {popup === 'choices' && <MeetingDialog title="GO에게 질문하기" hint="현재 회의에 필요한 내용을 선택하세요." close={close}>
      {prompts.map(prompt => <button type="button" key={prompt} className="mb plain" onClick={() => respond(prompt)}>{prompt}</button>)}
    </MeetingDialog>}
    {popup === 'action' && <MeetingDialog title="이번 회의에서 할 일" hint="회의록에 저장할 후속 업무를 확인하세요."
      close={close} cancel="대화로 돌아가기" actions={<button className="mb primary" type="button" onClick={() => show('task')}>{task ? '업무 수정' : '업무 추가'}</button>}>
      {task ? <TaskInfo task={task}/> : <p>등록된 후속 업무가 없어요.</p>}
    </MeetingDialog>}
    {popup === 'task' && <TaskForm task={task} lab={lab} close={close} commit={task => { if (update({ task })) close() }}/>}
    {popup === 'draft' && <MeetingForm mode="draft" initial={next} userId={userId} lab={lab} close={close}
      commit={draft => { if (update({ draft })) close() }}/>}
    {typeof popup === 'object' && <MeetingDialog title="연구 아카이브" hint={popup.project} close={close} cancel="참고자료로 돌아가기"
      actions={<button className="mb primary" type="button" onClick={() => { close(); void download(popup) }}>
        {popup.source === 'upload' ? '다운로드' : popup.source === 'nas' ? '경로 복사' : '링크 열기'}</button>}>
      <h3>{popup.name}</h3><p>{popup.type} · {popup.research}</p>{popup.description && <p>{popup.description}</p>}
    </MeetingDialog>}
    {popup === 'end' && <MeetingDialog title="회의를 마칠까요?" close={close} cancel="계속 진행"
      hint={body.trim() ? '입력 중인 발언도 함께 저장한 뒤 회의록을 검토합니다.' : '기록을 마친 뒤 회의록과 이름을 확인하고 다음 회의 일정을 정리해요.'}
      actions={<button className="mb primary" type="button" onClick={() => {
        update({ stage: 'review', notes: withPendingNote() })
      }}>종료하고 점검하기</button>}/>}
  </>
}
