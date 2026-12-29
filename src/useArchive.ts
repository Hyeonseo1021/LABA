import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createArchive } from './archive'
import { supabase } from './server'

type Data = Awaited<ReturnType<ReturnType<typeof createArchive>['load']>>
const empty: Data = { folders: [], studies: [], projects: [], items: [], members: [] }
const message = (error: unknown) => error instanceof Error ? error.message : '아카이브 요청을 처리하지 못했습니다.'

export function useArchive(lab: { id: string; name: string }, userId: string) {
  const service = useMemo(() => createArchive(supabase, lab.id, userId), [lab.id, userId])
  const [data, setData] = useState<Data>()
  const [failure, setFailure] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const sequence = useRef(0)
  const writing = useRef(false)

  const refresh = useCallback(async () => {
    const request = ++sequence.current
    setLoading(true)
    try {
      let result = await service.load(lab.name)
      const expired = result.items.filter(item => item.expired && item.deletedAt && item.ownerId === userId)
      if (expired.length && request === sequence.current) {
        try { await service.purge(expired.map(item=>item.id), true) }
        catch { /* 서버 상태를 다시 읽고 만료·삭제 중인 항목은 복구하지 못하게 한다. */ }
        result = await service.load(lab.name)
      }
      if (request !== sequence.current) return
      setData(result)
      setFailure('')
    } catch (error) {
      if (request !== sequence.current) return
      setFailure(message(error))
      setData(undefined)
    } finally {
      if (request === sequence.current) setLoading(false)
    }
  }, [service, lab.name, userId])

  useEffect(() => {
    const reload = () => { if (!writing.current) void refresh() }
    reload()
    window.addEventListener('focus', reload)
    return () => { ++sequence.current; window.removeEventListener('focus', reload) }
  }, [refresh])

  async function mutate<T>(work: () => Promise<T>, done: (value: T) => void, report: (error: string) => void) {
    if (writing.current) return
    writing.current = true
    ++sequence.current
    setSaving(true)
    setLoading(false)
    try {
      const result = await work()
      done(result)
      await refresh()
    } catch (error) {
      report(message(error))
    } finally {
      writing.current = false
      setSaving(false)
    }
  }

  return { service, data: data ?? empty, ready: !!data, failure, loading, saving, refresh, mutate }
}
