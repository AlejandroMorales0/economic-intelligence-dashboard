import { useCallback, useEffect, useRef, useState } from 'react'
import { indicatorIds, parseSeries } from './series'
import type { ChartSeriesId, Series } from './series'

export type LoadState = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; data: Series }
type PendingRequest = { controller: AbortController; timer: number }

// One independent request per configured indicator; opening a tile reuses its data.
export function useSeriesCollection() {
  const [states, setStates] = useState<Record<ChartSeriesId, LoadState>>(() =>
    Object.fromEntries(indicatorIds.map(id => [id, { kind: 'loading' }])) as Record<ChartSeriesId, LoadState>)
  const pending = useRef(new Map<ChartSeriesId, PendingRequest>())

  const reloadSeries = useCallback((ids: ChartSeriesId[]) => {
    for (const id of ids) {
      const previous = pending.current.get(id)
      if (previous) { previous.controller.abort(); window.clearTimeout(previous.timer) }
      const controller = new AbortController()
      let timedOut = false
      const timer = window.setTimeout(() => { timedOut = true; controller.abort() }, 15000)
      pending.current.set(id, { controller, timer })
      setStates(current => ({ ...current, [id]: { kind: 'loading' } }))
      void (async () => {
        try {
          const response = await fetch(`/api/series/${id}`, { signal: controller.signal })
          if (!response.ok) {
            let message = 'Could not load saved data. Check that the local read API is running.'
            try {
              const body = await response.json()
              if (typeof body.error?.message === 'string') message = body.error.message
            } catch { /* Vite can return a non-JSON response when the API is stopped. */ }
            throw new Error(message)
          }
          const data = parseSeries(await response.json(), id)
          if (!controller.signal.aborted) setStates(current => ({ ...current, [id]: { kind: 'ready', data } }))
        } catch (error) {
          if (pending.current.get(id)?.controller === controller && (!controller.signal.aborted || timedOut)) {
            const message = timedOut ? 'The request timed out. Check that the local read API is running.'
              : error instanceof Error ? error.message : 'Unable to load saved data.'
            setStates(current => ({ ...current, [id]: { kind: 'error', message } }))
          }
        } finally {
          window.clearTimeout(timer)
          if (pending.current.get(id)?.controller === controller) pending.current.delete(id)
        }
      })()
    }
  }, [])

  useEffect(() => {
    const requests = pending.current
    reloadSeries(indicatorIds)
    return () => {
      for (const request of requests.values()) { request.controller.abort(); window.clearTimeout(request.timer) }
      requests.clear()
    }
  }, [reloadSeries])

  return { states, reloadSeries }
}
