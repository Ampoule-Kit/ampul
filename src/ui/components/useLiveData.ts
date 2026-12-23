import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../../problems/errorMessage.ts'

const refreshMilliseconds = 2000

// Loads data now and again every two seconds. The last data stays on screen while the next
// load runs, so lists never blank out between refreshes. A load still running when the next is
// due is left to finish instead of starting another, as some, like docker stats, take seconds;
// a refresh asked for meanwhile, such as after an action, runs once it finishes.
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
    let loading = false
    let loadAgain = false
    const loadNow = (asked: boolean) => {
      if (loading) {
        loadAgain ||= asked
        return
      }
      loading = true
      latestLoad
        .current()
        .then(
          (loaded) => {
            if (active) {
              setData(loaded)
              setError(undefined)
            }
            return undefined
          },
          (failure: unknown) => {
            if (active) setError(errorMessage(failure))
          },
        )
        .finally(() => {
          loading = false
          if (loadAgain && active) {
            loadAgain = false
            loadNow(false)
          }
        })
    }
    loadNowRef.current = () => loadNow(true)
    loadNow(false)
    const timer = setInterval(() => loadNow(false), refreshMilliseconds)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  const refresh = useCallback(() => loadNowRef.current(), [])
  return { data, error, refresh }
}
