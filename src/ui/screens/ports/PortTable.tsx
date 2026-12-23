import { Box, Text } from 'ink'
import {
  type ListensOn,
  type PortReach,
  type PortRow,
  rowPortsText,
} from '../../../lan/portRows.ts'
import { colorOrTerminalDefault, colors, symbols, type ThemeColor } from '../../theme.ts'

const portColumnWidth = 14
const protocolColumnWidth = 10
const listensOnColumnWidth = 17

const reachDisplay: Record<PortReach, { marker: string; label: string; color: ThemeColor }> = {
  network: {
    marker: symbols.running,
    label: 'this machine and your network',
    color: colors.success,
  },
  opening: { marker: symbols.pending, label: 'opening to your network…', color: colors.accent },
  closing: { marker: symbols.pending, label: 'closing to your network…', color: colors.accent },
  machine: { marker: symbols.running, label: 'this machine', color: colors.accent },
  container: { marker: symbols.stopped, label: 'only inside the container', color: colors.muted },
  busy: { marker: symbols.warning, label: 'in use on this machine', color: colors.warning },
  idle: { marker: symbols.stopped, label: 'nothing listening', color: colors.muted },
}

const listensOnLabels: Record<ListensOn, string> = {
  all: 'all addresses',
  loopback: 'localhost',
  nothing: '–',
}

export function PortTable({ rows, focusedIndex }: { rows: PortRow[]; focusedIndex: number }) {
  return (
    <Box flexDirection="column" marginTop={1}>
      <Box>
        <Text> </Text>
        <Box width={portColumnWidth}>
          <Text bold>PORT</Text>
        </Box>
        <Box width={protocolColumnWidth}>
          <Text bold>PROTOCOL</Text>
        </Box>
        <Box width={listensOnColumnWidth}>
          <Text bold>APP LISTENS ON</Text>
        </Box>
        <Text bold>REACHABLE FROM</Text>
      </Box>
      {rows.map((row, index) => {
        const isFocused = index === focusedIndex
        const reach = reachDisplay[row.reach]
        return (
          <Box key={`${row.protocol}-${row.first}`}>
            <Text color={colors.accent}>{isFocused ? symbols.pointer : ' '} </Text>
            <Box width={portColumnWidth}>
              <Text
                bold={isFocused}
                {...colorOrTerminalDefault(isFocused ? colors.accent : undefined)}
              >
                {rowPortsText(row)}
              </Text>
            </Box>
            <Box width={protocolColumnWidth}>
              <Text>{row.protocol}</Text>
            </Box>
            <Box width={listensOnColumnWidth}>
              <Text color={colors.muted}>{listensOnLabels[row.listensOn]}</Text>
            </Box>
            <Text color={reach.color}>
              {reach.marker} {reach.label}
              {row.closedToNetwork && <Text color={colors.warning}> · closed to your network</Text>}
            </Text>
          </Box>
        )
      })}
    </Box>
  )
}
