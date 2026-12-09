import { Box, Text, useInput } from 'ink'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import {
  formatOptionalBytes,
  unusedVolumes,
  type VolumeRow,
} from '../../../engine/management/inventory.ts'
import { Description } from '../../components/Description.tsx'
import { useListNavigation } from '../../components/useListNavigation.ts'
import { useLiveData } from '../../components/useLiveData.ts'
import { colors } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'
import { Table, type TableRow } from './Table.tsx'

function tableRow(row: VolumeRow): TableRow {
  const inUse = row.usedBy.length > 0
  return {
    key: row.name,
    cells: [
      row.name,
      formatOptionalBytes(row.sizeBytes),
      {
        text: inUse ? row.usedBy.join(', ') : 'not in use',
        color: inUse ? colors.success : colors.muted,
      },
      { text: row.isAmpul ? 'ampul' : '', color: colors.accent },
    ],
  }
}

function describeVolume(row: VolumeRow): string {
  const size = row.sizeBytes === undefined ? '' : `, ${formatOptionalBytes(row.sizeBytes)}`
  return `${row.name}${size}${row.isAmpul ? ', kept by ampul across rebuilds' : ''}`
}

export function volumeActions(
  rows: VolumeRow[],
  focused: VolumeRow | undefined,
  management: EngineManagement,
): ScreenAction[] {
  const unused = unusedVolumes(rows)
  const { commands } = management
  const actions: ScreenAction[] = []
  if (focused) {
    const { name } = focused
    actions.push({
      key: 'd',
      label: 'delete',
      commands: [commands.deleteVolume(name)],
      refusal:
        focused.usedBy.length > 0
          ? `${name} is in use by ${focused.usedBy.join(', ')}. Delete ${focused.usedBy.length === 1 ? 'that container' : 'those containers'} first.`
          : undefined,
      confirmation: {
        title: `Delete the volume ${name}?`,
        removes: [describeVolume(focused)],
        yesLabel: 'Delete',
      },
      done: `Deleted ${name}.`,
    })
  }
  actions.push({
    key: 'p',
    label: 'prune unused',
    commands: [commands.pruneVolumes()],
    refusal: unused.length === 0 ? 'Every volume is in use by a container.' : undefined,
    confirmation: {
      title: `Delete the ${unused.length === 1 ? 'volume' : `${unused.length} volumes`} no container uses?`,
      removes: unused.map(describeVolume),
      yesLabel: 'Prune',
    },
    done: 'Deleted every unused volume.',
  })
  return actions
}

export function VolumesSection({
  engine,
  management,
  onBack,
}: {
  engine: ContainerEngine
  management: EngineManagement
  onBack: () => void
}) {
  const { data: rows, error, refresh } = useLiveData(() => management.loadVolumes())
  const actions = useScreenActions(engine, management.commandText, refresh)
  const list = rows ?? []
  const navigation = useListNavigation(Math.max(list.length, 1))
  const focusedIndex = Math.min(navigation.focusedIndex, Math.max(list.length - 1, 0))
  const focused = list[focusedIndex]
  const available = volumeActions(list, focused, management)

  useInput(
    (input, key) => {
      if (navigation.handleNavigationKey(input, key)) return
      if (key.escape || input === 'q') {
        onBack()
        return
      }
      const action = available.find((candidate) => candidate.key === input)
      if (action) actions.start(action)
    },
    { isActive: !actions.busy },
  )

  return (
    <Box flexDirection="column">
      <Text bold>Volumes</Text>
      <Text color={colors.muted}>
        {management.sizesEachContainer
          ? 'Each volume is a disk image that takes only the space written to it, and only one running container can use it at a time.'
          : 'Volumes keep data across containers. ampul keeps its package caches and the inner container engine’s data in them.'}
      </Text>
      {rows === undefined && !error ? (
        <Text color={colors.muted}>Loading…</Text>
      ) : (
        <Table
          columns={[
            { title: 'NAME', width: 36 },
            { title: 'SIZE', width: 10 },
            { title: 'USED BY', width: 30 },
            { title: '', width: 6 },
          ]}
          rows={list.map(tableRow)}
          focusedIndex={focusedIndex}
          empty="There are no volumes."
        />
      )}
      {error && <Description color={colors.danger}>{error}</Description>}
      {actions.view}
      {!actions.busy && (
        <CommandFooter
          actions={available}
          extra={[['↑↓', 'move']]}
          commandText={management.commandText}
        />
      )}
    </Box>
  )
}
