import { useState } from 'react'
import { Dialog } from './AccountUI'
import { archiveKey, readList, withoutExamples } from './data'
import type { ArchiveItem } from './data'
import { readBlob } from './blobStore'

// 이전 자료의 공개 범위는 변환하지 않는다. 본인이 등록한 원본만 회수할 수 있다.
export function LocalArchive({ labId, userId }: { labId: string; userId: string }) {
  const [opened, setOpened] = useState(false)
  const [error, setError] = useState('')
  const [items] = useState(() => {
    try {
      return withoutExamples(readList<ArchiveItem>(archiveKey(labId))).filter(i => i.ownerId === userId)
    } catch { return null }
  })
  if (!items?.length && items !== null) return null

  async function download(item: ArchiveItem) {
    setError('')
    try {
      const file = await readBlob(labId + ':' + item.id)
      if (!file) throw new Error()
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url
      a.download = item.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { setError('이 PC에서 원본 파일을 찾지 못했습니다.') }
  }

  return <>
    <button className="text-button" onClick={() => setOpened(true)}>이 PC의 이전 자료</button>
    {opened && <Dialog title="이 PC의 이전 자료" close={() => setOpened(false)}>
      <p>이 계정으로 등록한 예전 자료입니다. 공유할 파일은 내려받아 새 자료로 등록하세요.</p>
      {(!items || error) && <p className="form-error" role="alert">{error || '이전 자료 목록을 읽을 수 없습니다.'}</p>}
      <div style={{ maxHeight: '45vh', overflow: 'auto', overflowWrap: 'anywhere' }}>
        {items?.map(item => <div key={item.id} className="info-row">
          <span>{item.deletedAt ? '휴지통' : item.research}</span>
          <div>{item.name}<br/>{item.source === 'upload'
            ? <button className="text-button" onClick={() => void download(item)}>원본 다운로드</button>
            : <code>{item.location}</code>}</div>
        </div>)}
      </div>
    </Dialog>}
  </>
}
