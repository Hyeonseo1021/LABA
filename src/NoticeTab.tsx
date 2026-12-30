import { useMemo, useState } from 'react'
import type { Lab, Member } from './accounts'
import { noticeList } from './dashboardStore'
import { useList } from './useList'

export default function NoticeTab({ lab, member }: { lab: Lab; member: Member }) {
  const list = useMemo(() => noticeList(lab.id), [lab.id])
  const notices = useList(list)
  const [writing, write] = useState(false)
  const manager = member.role !== '구성원'

  if (notices.failed) return <p role="alert">저장된 목록을 읽을 수 없습니다.</p>
  if (!notices.ready) return <p role="status">불러오는 중…</p>
  return <>
    {manager && !writing && <button className="button dark" onClick={() => write(true)}>공지 작성</button>}
    {writing && <form className="workspace-form" onSubmit={async e => {
      e.preventDefault()
      const fields = new FormData(e.currentTarget)
      const title = String(fields.get('title')).trim()
      const body = String(fields.get('body')).trim()
      if (!title || !body) return notices.report('제목과 내용을 입력해 주세요.')
      if (await notices.put({ id: crypto.randomUUID(), title, body, author: member.name, read: [member.userId] })) write(false)
    }}>
      <label className="field">제목<input name="title" maxLength={100} required/></label>
      <label className="field">내용<textarea name="body" required maxLength={3000}/></label>
      <div className="switch-actions"><button className="button" type="button" onClick={() => write(false)}>취소</button>
        <button className="button dark">연구실에 등록</button></div>
    </form>}
    {!notices.items.length && !writing && <p>등록된 공지가 없습니다.</p>}
    {notices.items.map(notice => <details key={notice.id} className="home-notice" onToggle={e => {
      if (e.currentTarget.open && !notice.read.includes(member.userId))
        void notices.put({ ...notice, read: [...notice.read, member.userId] })
    }}>
      <summary>{notice.title}{!notice.read.includes(member.userId) && ' · 안 읽음'}</summary>
      <small>{notice.author}</small><p>{notice.body}</p>
    </details>)}
    {notices.message && <p role="status">{notices.message}</p>}
  </>
}
