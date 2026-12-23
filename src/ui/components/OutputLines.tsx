import { Text } from 'ink'
import { colors } from '../theme.ts'

// Lines a program printed, each cut off at the edge of the terminal.
export function OutputLines({
  lines,
  prefix = '',
  muted = false,
}: {
  lines: string[]
  prefix?: string
  muted?: boolean
}) {
  return lines.map((line, index) => (
    // oxlint-disable-next-line react/no-array-index-key -- a line has no identity but its place
    <Text key={index} wrap="truncate-end" {...(muted ? { color: colors.muted } : {})}>
      {prefix}
      {line}
    </Text>
  ))
}
