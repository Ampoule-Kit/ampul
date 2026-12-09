import { Box, Text } from 'ink'
import type { ReactNode } from 'react'
import { ampulVersion } from '../../version.ts'
import { colors } from '../theme.ts'
import { useTerminalSize } from './useListHeight.ts'

interface HeaderProps {
  title: string
  subtitle?: string
  // Shown at the right end of the title line, such as the container runtime's state.
  aside?: ReactNode
}

const widestRule = 80

export function Header({ title, subtitle, aside }: HeaderProps) {
  const ruleWidth = Math.min(widestRule, useTerminalSize().columns ?? widestRule)
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Box width={ruleWidth} justifyContent="space-between" flexWrap="wrap">
        <Text>
          <Text backgroundColor={colors.brand} color="black" bold>
            {' ampul '}
          </Text>{' '}
          <Text bold>{title}</Text> <Text color={colors.muted}>v{ampulVersion}</Text>
        </Text>
        {aside}
      </Box>
      {subtitle && <Text color={colors.muted}>{subtitle}</Text>}
      <Text color={colors.muted} dimColor>
        {'─'.repeat(ruleWidth)}
      </Text>
    </Box>
  )
}
