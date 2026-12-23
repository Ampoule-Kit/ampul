import type { Key } from 'ink'
import { useState } from 'react'

export interface ListNavigation {
  focusedIndex: number
  handleNavigationKey: (input: string, key: Key) => boolean
  focus: (index: number) => void
}

// The index in a list of this length: past the end becomes the last item, and 0 when there is
// none, as when a list that follows live data shrinks.
export function indexWithin(index: number, itemCount: number): number {
  return Math.max(0, Math.min(index, itemCount - 1))
}

// The index one step away, going round at either end.
export function steppedIndex(index: number, step: number, itemCount: number): number {
  if (itemCount === 0) return 0
  return (indexWithin(index, itemCount) + step + itemCount) % itemCount
}

// `initialIndex` may be the -1 of a findIndex that found nothing, which starts at the top.
export function useListNavigation(itemCount: number, initialIndex = 0): ListNavigation {
  const [index, setIndex] = useState(initialIndex)
  const moveFocusBy = (step: number) =>
    setIndex((current) => steppedIndex(current, step, itemCount))

  const handleNavigationKey = (input: string, key: Key): boolean => {
    if (key.upArrow || input === 'k') moveFocusBy(-1)
    else if (key.downArrow || input === 'j') moveFocusBy(1)
    else if (key.home) setIndex(0)
    else if (key.end) setIndex(itemCount - 1)
    else return false
    return true
  }

  return { focusedIndex: indexWithin(index, itemCount), handleNavigationKey, focus: setIndex }
}
