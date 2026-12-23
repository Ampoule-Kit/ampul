import { Box, Text } from 'ink'
import { colorOrTerminalDefault, colors, symbols } from '../theme.ts'

interface SelectionRowProps {
  label: string
  labelWidth: number
  hint: string | undefined
  // Why it stays selected.
  reason: string | undefined
  isFocused: boolean
  isSelected: boolean
  // At most one of its group can be selected.
  isExclusive: boolean
  isLocked?: boolean
}

function selectionMark(isSelected: boolean, isExclusive: boolean): string {
  if (isExclusive) return isSelected ? symbols.radioSelected : symbols.radioUnselected
  return isSelected ? symbols.selected : symbols.unselected
}

export function SelectionRow({
  label,
  labelWidth,
  hint,
  reason,
  isFocused,
  isSelected,
  isExclusive,
  isLocked = false,
}: SelectionRowProps) {
  return (
    <Text>
      <Text color={colors.accent}>{isFocused ? symbols.pointer : ' '}</Text>{' '}
      <Text color={isSelected ? colors.success : colors.muted} dimColor={isLocked}>
        {selectionMark(isSelected, isExclusive)}
      </Text>{' '}
      <Text {...colorOrTerminalDefault(isFocused ? colors.accent : undefined)} bold={isFocused}>
        {hint || reason ? label.padEnd(labelWidth) : label}
      </Text>
      {hint && <Text color={colors.muted}>{hint}</Text>}
      {reason && (
        <Text color={colors.muted} dimColor>
          {hint ? '  ' : ''}
          {symbols.arrow} {reason}
        </Text>
      )}
    </Text>
  )
}

export function SectionHeading({
  title,
  isFirstVisible,
}: {
  title: string
  isFirstVisible: boolean
}) {
  return (
    <Box marginTop={isFirstVisible ? 0 : 1}>
      <Text color={colors.accent} bold>
        {title}
      </Text>
    </Box>
  )
}
