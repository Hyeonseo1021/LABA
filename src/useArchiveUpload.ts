import { useEffect, useRef, useState } from 'react'
import { fileLimit } from './archive'
import { supabase, transferArchiveFile } from './server'

type Transfer = { id: string; key: string; controller: AbortController }
async function discard(transfer: Transfer) {
  transfer.controller.abort()
  const { error } = await supabase.storage.from('archive').remove([transfer.key])
  if (error) throw Error('임시 파일을 정리하지 못했습니다. 네트워크 연결을 확인해 주세요.')
}

export function useArchiveUpload(lab: string, user: string, report: (message: string) => void) {
  const active = useRef<Transfer | undefined>(undefined)
  const [fraction, setFraction] = useState(0)
  const [ready, setReady] = useState<string>()
  const [failed, setFailed] = useState(false)
  const forget = () => {
    active.current = undefined
    setReady(undefined)
    setFraction(0)
    setFailed(false)
  }
  const cancel = () => {
    const old = active.current
    forget()
    if (old) void discard(old).catch((e) => report(e.message))
  }
  useEffect(
    () => () => {
      if (active.current) void discard(active.current).catch(() => {})
    },
    []
  )
  function start(file: File) {
    cancel()
    if (file.size > fileLimit) {
      setFailed(true)
      report('파일은 50MB 이하만 등록할 수 있습니다.')
      return
    }
    const id = crypto.randomUUID()
    const key = [lab, user, id].join('/')
    const controller = new AbortController()
    active.current = { id, key, controller }
    void transferArchiveFile(key, file, controller.signal, (f) => {
      if (active.current?.id === id) setFraction(f)
    })
      .then(() => {
        if (active.current?.id === id) {
          setReady(id)
          setFraction(1)
        }
      })
      .catch((e) => {
        if (active.current?.id !== id) return
        setFailed(true)
        report(e.message)
      })
  }
  return { start, cancel, forget, fraction, ready, failed }
}
