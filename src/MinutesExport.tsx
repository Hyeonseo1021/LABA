import { useEffect, useState } from 'react'
import type { ComponentProps } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { MinutesDocument } from './MinutesDocument'

type Status = 'ready' | 'exporting' | 'saved' | 'failed' | 'unavailable'

export function MinutesExport(props: ComponentProps<typeof MinutesDocument>) {
  const [status, setStatus] = useState<Status>('ready')
  const busy = status === 'exporting'
  useEffect(() => {
    if (status !== 'saved') return
    const timeout = window.setTimeout(() => setStatus('ready'), 3000)
    return () => window.clearTimeout(timeout)
  }, [status])

  async function save() {
    if (busy) return
    const { day, title } = props.record.event
    // The native print request must see the committed, print-only document.
    flushSync(() => setStatus('exporting'))
    try {
      if (window.labaMinutes) {
        const result = await window.labaMinutes.savePdf(day + '_' + title)
        setStatus(result === 'cancelled' ? 'ready' : result)
      } else if (typeof window.print === 'function') {
        window.print()
        setStatus('ready')
      } else {
        setStatus('unavailable')
      }
    } catch {
      setStatus('failed')
    }
  }

  return <>
    <button type="button" className="mb primary" onClick={() => void save()} disabled={busy} aria-live="polite">
      {busy ? 'PDF 만드는 중…' : status === 'saved' ? 'PDF 저장 완료' : 'PDF 내보내기'}
    </button>
    {busy && createPortal(<MinutesDocument {...props}/>, document.body)}
    {(status === 'failed' || status === 'unavailable') && <span className="minutes-export-error" role="alert">
      {status === 'unavailable' ? '앱을 다시 시작한 뒤 PDF를 저장하세요.' :
        'PDF를 저장하지 못했습니다. 파일이 열려 있는지 확인하고 다시 시도하세요.'}
    </span>}
  </>
}
