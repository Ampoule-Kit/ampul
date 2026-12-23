import { Text } from 'ink'
import type { RuntimeStatus } from '../../engine/RuntimeControl.ts'
import { runtimeStatusColors, runtimeStatusSymbol } from '../runtimeStatusDisplay.ts'
import { colors, symbols } from '../theme.ts'

// The container runtime ampul uses, and whether it runs, as a coloured label.
export function RuntimeChip({
  engineName,
  status,
  armedLabel,
}: {
  engineName: string
  status: RuntimeStatus | undefined
  // Shown instead of the status while a key waits to be pressed again.
  armedLabel?: string | undefined
}) {
  if (armedLabel) {
    return (
      <Text backgroundColor={colors.warning} color="black" bold>
        {` ${symbols.warning} ${engineName} · ${armedLabel} `}
      </Text>
    )
  }
  if (status === undefined) {
    return <Text color={colors.muted}>{` ${symbols.pending} ${engineName} `}</Text>
  }
  return (
    <Text backgroundColor={runtimeStatusColors[status]} color="black" bold>
      {` ${runtimeStatusSymbol(status)} ${engineName} · ${status} `}
    </Text>
  )
}
