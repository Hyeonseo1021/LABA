import { useState } from 'react'
import type { FormEvent } from 'react'
import { Dialog } from './AccountUI'
import type { Notice } from './dashboardStore'
import { heading } from './notice'
import { draftNoticeBody } from './noticeAI'
import { Toggle } from './ScheduleEditor'

type Props = {
  current?: Notice
  authorId: string
  author: string
  memberCount: number
  message: string
  report: (text: string) => void
  save: (notice: Notice) => Promise<boolean>
  close: () => void
}

type Draft = 'loading' | { text: string | null }

const stamp = (iso: string) => {
  const date = new Date(iso)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}.${two(date.getMonth() + 1)}.${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`
}

export default function NoticeEditor({ current, authorId, author, memberCount, message, report, save, close }: Props) {
  const published = !!current && !current.draft
  const [initial] = useState(() => ({
    title: current?.title ?? '', urgent: !!current?.urgent, category: current?.category ?? '', body: current?.body ?? '',
    pinned: !!current?.pinned, eventDay: current?.eventDay ?? '', eventTime: current?.eventTime ?? '',
    files: current?.attachments ?? [],
  }))
  const [form, setForm] = useState(initial)
  const set = (change: Partial<typeof form>) => setForm(old => ({ ...old, ...change }))
  const [preview, setPreview] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [draft, setDraft] = useState<Draft>()
  const [soon, setSoon] = useState('')

  function addFiles(files: FileList | null) {
    if (!files) return
    // 파일 내용은 저장하지 않고 이름만 남긴다.
    const names = [...new Set([...form.files, ...[...files].map(file => file.name)])]
    set({ files: names.slice(0, 5) })
  }
  async function writeDraft() {
    if (!form.title.trim()) return report('AI 초안을 만들려면 제목을 먼저 입력해 주세요.')
    report('')
    setDraft('loading')
    let text: string | null = null
    try {
      text = await draftNoticeBody({ title: form.title.trim(), category: form.category, eventDay: form.eventDay, eventTime: form.eventTime })
    } catch { report('초안을 만들지 못했어요. 잠시 후 다시 시도해 주세요.') }
    // 기다리는 동안 창을 닫았으면 다시 열지 않는다.
    setDraft(open => open === 'loading' ? { text } : open)
  }
  function build(asDraft: boolean): Notice {
    const now = new Date().toISOString()
    return {
      id: current?.id ?? crypto.randomUUID(),
      author: current?.author ?? author,
      authorId: current?.authorId ?? authorId,
      read: published ? current.read : [authorId],
      createdAt: published ? current.createdAt : now,
      updatedAt: published ? now : undefined,
      editor: published ? author : undefined,
      draft: asDraft || undefined,
      title: form.title.trim(), body: form.body.trim(), urgent: form.urgent,
      category: (form.category || undefined) as Notice['category'], pinned: form.pinned,
      eventDay: form.eventDay || undefined, eventTime: form.eventDay && form.eventTime || undefined,
      attachments: form.files.length ? form.files : undefined,
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!form.title.trim() || !form.body.trim()) return report('제목과 본문을 입력해 주세요.')
    if (!form.category) return report('카테고리를 선택해 주세요.')
    if (await save(build(false))) close()
  }
  async function saveDraft() {
    if (!form.title.trim()) return report('임시저장하려면 제목을 입력해 주세요.')
    if (await save(build(true))) close()
  }
  const back = () => JSON.stringify(form) === JSON.stringify(initial) ? close() : setLeaving(true)

  return <form className="notice-editor" onSubmit={submit} noValidate>
    <header>
      <h1>{published ? '공지 수정' : '공지 작성'}</h1>
      <button type="button" className="notice-back" onClick={back}>← 목록으로</button>
    </header>
    {published && <div className="notice-editing">
      <strong>● 수정 중 · 기존 공지를 편집하고 있어요.</strong>
      {current.updatedAt ? <span>마지막 수정 {stamp(current.updatedAt)} · {current.editor}</span>
        : current.createdAt && <span>작성 {stamp(current.createdAt)} · {current.author}</span>}
    </div>}
    <div className="notice-editor-columns">
      <section className="notice-fields card" aria-label="공지 내용">
        <label className="field">제목 *<input autoFocus value={form.title} maxLength={100} placeholder="제목을 입력하세요"
          onChange={e => set({ title: e.target.value })}/></label>
        <div className="notice-pair">
          <div className="field">중요도 *
            <div className="schedule-options">{[true, false].map(value => <button type="button" key={String(value)}
              aria-pressed={form.urgent === value} onClick={() => set({ urgent: value })}>{value ? '긴급' : '일반'}</button>)}</div>
          </div>
          <label className="field">카테고리 *<select value={form.category} onChange={e => set({ category: e.target.value as typeof form.category })}>
            <option value="">선택해 주세요</option><option value="행정">행정</option><option value="연구">연구</option>
          </select></label>
        </div>
        <div className="field">본문 *
          <div className="notice-body">
            <div className="notice-toolbar">
              {/* 서식 버튼은 모양만 있다. */}
              <span className="toolbar-mock" title="서식 기능은 준비 중이에요" aria-hidden="true">
                <span>본문 ⌄</span><b>B</b><i>I</i><u>U</u><span>|</span><span>≡</span><span>☷</span><span>|</span><span>↗</span><span>▨</span>
              </span>
              {!published && <span className="notice-ai">
                <small>제목과 일정을 바탕으로 본문 초안을 작성해요</small>
                <button type="button" onClick={writeDraft}>AI로 본문 작성</button>
              </span>}
            </div>
            <textarea aria-label="본문" value={form.body} maxLength={3000} placeholder="내용을 입력하세요"
              onChange={e => set({ body: e.target.value })}/>
          </div>
        </div>
        <div className="field">
          <div className="schedule-caption">첨부파일<small>지금은 파일 이름만 남아요 · 최대 5개</small></div>
          <label className="notice-drop" onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); addFiles(e.dataTransfer.files) }}>
            <span aria-hidden="true">⇧</span>
            <span>파일을 끌어다 놓거나 클릭해 선택하세요<small>PDF, DOCX, PPTX, HWP</small></span>
            <input type="file" multiple accept=".pdf,.docx,.pptx,.hwp" onChange={e => { addFiles(e.target.files); e.target.value = '' }}/>
          </label>
          {form.files.map(name => <div className="notice-file" key={name}>
            <b>{(name.split('.').pop() ?? '').slice(0, 4).toUpperCase()}</b><span>{name}</span>
            <button type="button" aria-label={name + ' 빼기'} onClick={() => set({ files: form.files.filter(file => file !== name) })}>×</button>
          </div>)}
        </div>
      </section>

      <section className="notice-settings card" aria-label="게시 설정">
        <h2><span aria-hidden="true">☷</span>게시 설정</h2>
        <div className="notice-setting-row">
          <div>상단 고정<small>목록 상단에서 먼저 보여요</small></div>
          <Toggle label="상단 고정" enabled={form.pinned} change={() => set({ pinned: !form.pinned })}/>
        </div>
        <div className="field">공지 대상
          <div className="schedule-options">
            <button type="button" aria-pressed="true" onClick={() => setSoon('')}>전체</button>
            <button type="button" aria-pressed="false" onClick={() => setSoon('특정 멤버 지정은 준비 중이에요.')}>특정 멤버</button>
          </div>
          <small>연구실 구성원 {memberCount}명이 볼 수 있어요.</small>
        </div>
        <div className="notice-when">
          <label className="field">관련 일정<input type="date" min="1900-01-01" max="9999-12-31" value={form.eventDay}
            onChange={e => set({ eventDay: e.target.value })}/></label>
          <label className="field">시간<input type="time" value={form.eventTime} disabled={!form.eventDay}
            onChange={e => set({ eventTime: e.target.value })}/></label>
        </div>
        <label className="notice-check"><input type="checkbox" disabled/>
          <span>캘린더에 자동 등록<small>다음 단계에서 동작해요.</small></span></label>
        <div className="field">게시 예약
          <div className="schedule-options">
            <button type="button" aria-pressed="true" onClick={() => setSoon('')}>즉시 게시</button>
            <button type="button" aria-pressed="false" onClick={() => setSoon('예약 게시는 준비 중이에요.')}>날짜 지정</button>
          </div>
          <small role="status">{soon || (published ? '수정 완료 시 공지 내용이 바로 반영됩니다.' : '등록하면 바로 게시됩니다.')}</small>
        </div>
        {message && <p role="alert">{message}</p>}
        <footer>
          {published ? <>
            <button type="button" className="button" onClick={back}>취소</button>
            <button className="button dark">수정 완료</button>
          </> : <>
            <button type="button" className="button" onClick={saveDraft}>임시저장</button>
            <button type="button" className="button" onClick={() => setPreview(true)}>미리보기</button>
            <button className="button dark">등록</button>
          </>}
        </footer>
      </section>
    </div>

    {preview && <Dialog title="미리보기" close={() => setPreview(false)}>
      <strong>{heading({ title: form.title || '(제목 없음)', category: (form.category || undefined) as Notice['category'] })}</strong>
      <small>{form.urgent ? '긴급' : '일반'} · {author}{form.eventDay && ' · 관련 일정 ' + form.eventDay + ' ' + form.eventTime}</small>
      <p className="notice-text">{form.body || '(본문 없음)'}</p>
      {form.files.map(name => <small key={name}>첨부: {name}</small>)}
    </Dialog>}
    {draft && <Dialog title="AI 본문 초안" close={() => setDraft(undefined)}>
      {draft === 'loading' ? <p role="status">초안을 만들고 있어요…</p>
        : draft.text === null ? <p role="status">AI 연결 준비 중이에요. 지금은 본문을 직접 입력해 주세요.</p>
        : <>
          <label className="field">초안 확인<textarea rows={10} value={draft.text} onChange={e => setDraft({ text: e.target.value })}/></label>
          {form.body.trim() && <p>적용하면 지금 입력한 본문이 초안으로 바뀝니다.</p>}
          <div className="switch-actions">
            <button type="button" className="button" onClick={() => setDraft(undefined)}>취소</button>
            <button type="button" className="button dark" onClick={() => { set({ body: draft.text!.slice(0, 3000) }); setDraft(undefined) }}>적용</button>
          </div>
        </>}
    </Dialog>}
    {leaving && <Dialog title="작성을 그만둘까요?" close={() => setLeaving(false)}>
      <p>저장하지 않은 내용은 사라집니다.</p>
      <div className="switch-actions">
        <button type="button" className="button" onClick={() => setLeaving(false)}>계속 작성</button>
        <button type="button" className="button danger" onClick={close}>나가기</button>
      </div>
    </Dialog>}
  </form>
}
