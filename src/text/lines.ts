// The lines of a program's output without the blank ones around it; none when it printed nothing.
export function outputLines(output: string): string[] {
  const trimmed = output.trim()
  return trimmed ? trimmed.split('\n') : []
}

// The values of output that lists one per line.
export function listedValues(output: string): string[] {
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}
