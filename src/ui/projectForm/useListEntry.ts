import { useState } from 'react'
import type { ListEntryOutcome } from './listEntryOutcome.ts'

interface ListEntry {
  items: string[]
  text: string
  problem: string | undefined
  change: (text: string) => void
  submit: (text: string) => void
  removeLast: () => void
}

// A list filled one line at a time: a line is added when entered, and an empty line finishes.
export function useListEntry(options: {
  initialItems: string[]
  initialText?: string
  evaluate: (text: string, items: string[]) => ListEntryOutcome<string>
  onFinish: (items: string[]) => void
}): ListEntry {
  const [items, setItems] = useState(options.initialItems)
  const [text, setText] = useState(options.initialText ?? '')
  const [problem, setProblem] = useState<string>()

  const change = (changed: string) => {
    setText(changed)
    setProblem(undefined)
  }
  const submit = (submitted: string) => {
    const outcome = options.evaluate(submitted, items)
    if (outcome.kind === 'finish') {
      options.onFinish(items)
    } else if (outcome.kind === 'problem') {
      setProblem(outcome.message)
    } else {
      setItems([...items, ...outcome.items])
      change('')
    }
  }
  return { items, text, problem, change, submit, removeLast: () => setItems(items.slice(0, -1)) }
}
