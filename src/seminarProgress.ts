import type { SeminarTalk } from './data'

export type PresentationProgress = {
  readonly presenterId: string
  readonly elapsed: Readonly<Record<string, number>>
  readonly startedAt?: number
}

export function reconcilePresentation(
  previous: PresentationProgress | undefined,
  talks: readonly SeminarTalk[] | undefined,
): PresentationProgress | undefined {
  const first = talks?.[0]
  if (!first || !talks) return undefined
  if (!previous) return { presenterId: first.presenterId, elapsed: {} }
  const speakers = new Set(talks.map(talk => talk.presenterId))
  const elapsed = Object.fromEntries(Object.entries(previous.elapsed).filter(([id]) => speakers.has(id)))
  return speakers.has(previous.presenterId) ? { ...previous, elapsed } : { presenterId: first.presenterId, elapsed }
}

export function elapsedMs(progress: PresentationProgress, now: number) {
  const running = progress.startedAt === undefined ? 0 : Math.max(0, now - progress.startedAt)
  return (progress.elapsed[progress.presenterId] ?? 0) + running
}

function stopTimer(progress: PresentationProgress, ms: number): PresentationProgress {
  const { presenterId, elapsed } = progress
  return { presenterId, elapsed: { ...elapsed, [presenterId]: ms } }
}

export function toggleTimer(progress: PresentationProgress, now: number): PresentationProgress {
  return progress.startedAt === undefined
    ? { ...progress, startedAt: now }
    : stopTimer(progress, elapsedMs(progress, now))
}

export function resetTimer(progress: PresentationProgress) {
  return stopTimer(progress, 0)
}

export function moveToPresenter(progress: PresentationProgress, presenterId: string, now: number): PresentationProgress {
  if (presenterId === progress.presenterId) return progress
  return { ...stopTimer(progress, elapsedMs(progress, now)), presenterId }
}
