import { useEffect, useState } from 'react'
import type { List } from './dashboardStore'

// 화면에서 저장 목록을 쓸 때 사용한다. list는 useMemo로 만들어 넘긴다.
export function useList<T extends { id: string }>(list: List<T>) {
  const [items, setItems] = useState<T[]>()
  const [failed, setFailed] = useState(false)
  const [message, report] = useState('')

  useEffect(() => {
    let current = true
    setItems(undefined)
    setFailed(false)
    list.load().then(
      next => { if (current) setItems(next) },
      () => { if (current) setFailed(true) },
    )
    return () => { current = false }
  }, [list])

  async function change(work: () => Promise<T[]>) {
    try {
      setItems(await work())
      report('')
      return true
    } catch {
      report('이 PC의 저장 공간을 확인해 주세요.')
      return false
    }
  }

  return {
    items: items ?? [],
    ready: !!items,
    failed,
    message,
    report,
    put: (item: T, at?: number) => change(() => list.put(item, at)),
    remove: (id: string) => change(() => list.remove(id)),
  }
}
