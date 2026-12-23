import type { RuntimeStatus } from '../engine/RuntimeControl.ts'
import { colors, symbols } from './theme.ts'

export const runtimeStatusColors = {
  running: colors.success,
  starting: colors.warning,
  stopped: colors.danger,
} as const

export function runtimeStatusSymbol(status: RuntimeStatus): string {
  return status === 'running' ? symbols.running : symbols.stopped
}
