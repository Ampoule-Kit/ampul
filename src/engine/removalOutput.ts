import { outputLines } from '../text/lines.ts'

const alreadyGonePattern = /no such|not ?found|does not exist/i

// The lines of a failed removal that name a real failure: what does not exist needs no removing.
export function removalFailures(errorOutput: string): string[] {
  const lines = outputLines(errorOutput)
  if (lines.length === 0) return ['The container engine gave no reason.']
  return lines.filter((line) => !alreadyGonePattern.test(line))
}
