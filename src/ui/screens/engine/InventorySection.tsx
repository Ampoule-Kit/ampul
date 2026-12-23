import { Box, Text, useInput } from 'ink'
import type { ReactNode } from 'react'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import { Description } from '../../components/Description.tsx'
import type { KeyHint } from '../../components/KeyHints.tsx'
import { useListNavigation } from '../../components/useListNavigation.ts'
import { useLiveData } from '../../components/useLiveData.ts'
import { colors } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'
import { Table, type TableColumn, type TableRow } from './Table.tsx'

export interface SectionProps {
  engine: ContainerEngine
  management: EngineManagement
  onBack: () => void
}

interface InventorySectionProps<Row> extends SectionProps {
  title: string
  explanation: (rows: Row[]) => ReactNode
  columns: TableColumn[]
  empty: string
  load: () => Promise<Row[]>
  tableRow: (row: Row) => TableRow
  actionsFor: (rows: Row[], focused: Row | undefined) => ScreenAction[]
  // Does an action in another way than running its commands. Returns whether it did.
  interceptAction?: (action: ScreenAction, focused: Row | undefined) => boolean
}

const moveHint: KeyHint[] = [['↑↓', 'move']]

// A live list of what the engine holds, with the actions the focused row takes.
export function InventorySection<Row>({
  engine,
  management,
  onBack,
  title,
  explanation,
  columns,
  empty,
  load,
  tableRow,
  actionsFor,
  interceptAction,
}: InventorySectionProps<Row>) {
  const { data: rows, error, refresh } = useLiveData(load)
  const actions = useScreenActions(engine, management.commandText, refresh)
  const list = rows ?? []
  const navigation = useListNavigation(list.length)
  const focused = list[navigation.focusedIndex]
  const available = actionsFor(list, focused)

  useInput(
    (input, key) => {
      if (navigation.handleNavigationKey(input, key)) return
      if (key.escape || input === 'q') {
        onBack()
        return
      }
      const action = available.find((candidate) => candidate.key === input)
      if (action && !interceptAction?.(action, focused)) actions.start(action)
    },
    { isActive: !actions.busy },
  )

  return (
    <Box flexDirection="column">
      <Text bold>{title}</Text>
      <Text color={colors.muted}>{explanation(list)}</Text>
      {rows === undefined && !error ? (
        <Text color={colors.muted}>Loading…</Text>
      ) : (
        <Table
          columns={columns}
          rows={list.map(tableRow)}
          focusedIndex={navigation.focusedIndex}
          empty={empty}
        />
      )}
      {error && <Description color={colors.danger}>{error}</Description>}
      {actions.view}
      {!actions.busy && (
        <CommandFooter actions={available} extra={moveHint} commandText={management.commandText} />
      )}
    </Box>
  )
}
