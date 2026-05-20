import { useEffect, useRef } from 'react'

/**
 * Poll callback on an interval while `active` is true.
 * Skips first tick when skipImmediate is false (default: run after delay).
 */
export function usePoll(callback, intervalMs, active = true, runImmediately = true) {
  const saved = useRef(callback)
  saved.current = callback

  useEffect(() => {
    if (!active || !intervalMs) return undefined
    if (runImmediately) saved.current()
    const id = setInterval(() => saved.current(), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs, active, runImmediately])
}
