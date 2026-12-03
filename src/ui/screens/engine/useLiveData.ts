import { useCallback, useEffect, useRef, useState } from 'react'

export const refreshMilliseconds = 2000

// Loads data now and again every two seconds. The last data stays on screen while the next
// load runs, so lists never blank out between refreshes.
export function useLiveData<Data>(load: () => Promise<Data>): {
  data: Data | undefined
  error: string | undefined
  refresh: () => void
} {
  const [data, setData] = useState<Data>()
  const [error, setError] = useState<string>()
  const latestLoad = useRef(load)
  const loadNowRef = useRef<() => void>(() => {})

  useEffect(() => {
    latestLoad.current = load
  })

  useEffect(() => {
    let active = true
    const loadNow = () => {
      latestLoad.current().then(
        (loaded) => {
          if (active) {
            setData(loaded)
            setError(undefined)
          }
          return undefined
        },
        (failure: unknown) => {
          if (active) setError(failure instanceof Error ? failure.message : String(failure))
        },
      )
    }
    loadNowRef.current = loadNow
    loadNow()
    const timer = setInterval(loadNow, refreshMilliseconds)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  const refresh = useCallback(() => loadNowRef.current(), [])
  return { data, error, refresh }
}
