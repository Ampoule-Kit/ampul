import { Box, Text, useInput } from 'ink'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import {
  describeImage,
  formatBytes,
  formatOptionalBytes,
  type ImageRow,
  unusedImages,
} from '../../../engine/management/inventory.ts'
import { Description } from '../../components/Description.tsx'
import { useListNavigation } from '../../components/useListNavigation.ts'
import { useLiveData } from '../../components/useLiveData.ts'
import { colors } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'
import { Table, type TableRow } from './Table.tsx'

function tableRow(row: ImageRow): TableRow {
  const inUse = row.usedBy.length > 0
  return {
    key: `${row.reference}:${row.tag}`,
    cells: [
      row.name,
      row.tag,
      formatOptionalBytes(row.sizeBytes),
      {
        text: inUse ? `in use by ${row.usedBy.join(', ')}` : 'not in use',
        color: inUse ? colors.success : colors.muted,
      },
    ],
  }
}

export function imageActions(
  rows: ImageRow[],
  focused: ImageRow | undefined,
  management: EngineManagement,
): ScreenAction[] {
  const unused = unusedImages(rows)
  const { commands } = management
  const actions: ScreenAction[] = []
  if (focused) {
    const name = focused.reference
    actions.push({
      key: 'd',
      label: 'delete',
      commands: [commands.deleteImage(name)],
      refusal:
        focused.usedBy.length > 0
          ? `${name} is in use by ${focused.usedBy.join(', ')}. Delete ${focused.usedBy.length === 1 ? 'that container' : 'those containers'} first.`
          : undefined,
      confirmation: {
        title: `Delete the image ${name}?`,
        removes: [describeImage(focused)],
        yesLabel: 'Delete',
      },
      done: `Deleted ${name}.`,
    })
  }
  actions.push(
    {
      key: 'p',
      label: 'prune dangling',
      commands: [commands.pruneDanglingImages()],
      confirmation: {
        title: 'Remove dangling images?',
        removes: ['Image layers no tag points to any more, such as those left by earlier builds'],
        yesLabel: 'Prune',
      },
      done: 'Removed the dangling images.',
    },
    {
      key: 'a',
      label: 'prune all unused',
      commands: [commands.pruneUnusedImages()],
      refusal: unused.length === 0 ? 'Every image is in use by a container.' : undefined,
      confirmation: {
        title: `Remove the ${unused.length === 1 ? 'image' : `${unused.length} images`} no container uses?`,
        removes: unused.map(describeImage),
        yesLabel: 'Prune',
      },
      done: 'Removed every unused image.',
    },
  )
  return actions
}

export function ImagesSection({
  engine,
  management,
  onBack,
}: {
  engine: ContainerEngine
  management: EngineManagement
  onBack: () => void
}) {
  const { data: rows, error, refresh } = useLiveData(() => management.loadImages())
  const actions = useScreenActions(engine, management.commandText, refresh)
  const list = rows ?? []
  const navigation = useListNavigation(Math.max(list.length, 1))
  const focusedIndex = Math.min(navigation.focusedIndex, Math.max(list.length - 1, 0))
  const focused = list[focusedIndex]
  const available = imageActions(list, focused, management)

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

  const totalBytes = list.reduce((total, row) => total + (row.sizeBytes ?? 0), 0)
  return (
    <Box flexDirection="column">
      <Text bold>Images</Text>
      <Text color={colors.muted}>
        {list.length} images, {formatBytes(totalBytes)}. ampul names each project’s image
        ampul-&lt;project&gt;.
      </Text>
      {rows === undefined && !error ? (
        <Text color={colors.muted}>Loading…</Text>
      ) : (
        <Table
          columns={[
            { title: 'NAME', width: 44 },
            { title: 'TAG', width: 14 },
            { title: 'SIZE', width: 10 },
            { title: 'IN USE', width: 34 },
          ]}
          rows={list.map(tableRow)}
          focusedIndex={focusedIndex}
          empty="There are no images."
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
