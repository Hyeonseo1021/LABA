import type { Member } from './accounts'
import type { ActionItem } from './meetingRecords'

export function taskDirectory(members: readonly Member[], tasks: readonly ActionItem[]) {
  const byName = new Map<string, Member[]>()
  for (const member of members) {
    const group = byName.get(member.name) ?? []
    group.push(member)
    byName.set(member.name, group)
  }
  const options = members.map(member => {
    const group = byName.get(member.name)
    const label = group && group.length > 1
      ? member.name + ' (' + [member.department, member.position, group.indexOf(member) + 1].filter(Boolean).join(' · ') + ')'
      : member.name
    return { id: member.userId, label, name: member.name }
  })
  const labels = new Map(options.map(option => [option.id, option.label]))
  function ownerOf(task: ActionItem) {
    if (task.assigneeId) return task.assigneeId
    if (!task.assignee) return 'unassigned'
    const matches = byName.get(task.assignee)
    return matches?.length === 1 ? matches[0].userId : 'legacy:' + task.assignee
  }
  const counts = new Map<string, { id: string; label: string; count: number }>()
  const rows = tasks.map((task, index) => {
    const id = ownerOf(task)
    const label = labels.get(id) ?? (id === 'unassigned' ? '미정' : task.assignee + ' (기존 담당자)')
    counts.set(id, { id, label, count: (counts.get(id)?.count ?? 0) + 1 })
    return { task, index, id, label }
  })
  return { rows, options, filters: [...counts.values()], ownerOf }
}

export type TaskDirectory = ReturnType<typeof taskDirectory>
