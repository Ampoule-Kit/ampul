import { Box, Text, useInput } from 'ink'
import type { AppleContainerEngine } from '../../../engine/apple/AppleContainerEngine.ts'
import {
  engineCommands,
  formatBytes,
  type ImageRow,
  imageLabel,
  loadImageRows,
  unusedImages,
} from '../../../engine/apple/appleManagement.ts'
import { Description } from '../../components/Description.tsx'
import { useListNavigation } from '../../components/useListNavigation.ts'
import { colors } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'
import { Table, type TableRow } from './Table.tsx'
import { useLiveData } from './useLiveData.ts'

function tableRow(row: ImageRow): TableRow {
  const inUse = row.usedBy.length > 0
  return {
    key: row.image.reference,
    cells: [
      row.image.name,
      row.image.tag,
      formatBytes(row.image.sizeBytes),
      {
        text: inUse ? `in use by ${row.usedBy.join(', ')}` : 'not in use',
        color: inUse ? colors.success : colors.muted,
      },
    ],
  }
}

export function imageActions(rows: ImageRow[], focused: ImageRow | undefined): ScreenAction[] {
  const unused = unusedImages(rows)
  const actions: ScreenAction[] = []
  if (focused) {
    const name = imageLabel(focused.image)
    actions.push({
      key: 'd',
      label: 'delete',
      commands: [engineCommands.deleteImage(name)],
      refusal:
        focused.usedBy.length > 0
          ? `${name} is in use by ${focused.usedBy.join(', ')}. Delete ${focused.usedBy.length === 1 ? 'that container' : 'those containers'} first.`
          : undefined,
      confirmation: {
        title: `Delete the image ${name}?`,
        removes: [`${name}, ${formatBytes(focused.image.sizeBytes)}`],
        yesLabel: 'Delete',
      },
      done: `Deleted ${name}.`,
    })
  }
  actions.push(
    {
      key: 'p',
      label: 'prune dangling',
      commands: [engineCommands.pruneDanglingImages()],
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
      commands: [engineCommands.pruneUnusedImages()],
      refusal: unused.length === 0 ? 'Every image is in use by a container.' : undefined,
      confirmation: {
        title: `Remove the ${unused.length === 1 ? 'image' : `${unused.length} images`} no container uses?`,
        removes: unused.map(
          (row) => `${imageLabel(row.image)}, ${formatBytes(row.image.sizeBytes)}`,
        ),
        yesLabel: 'Prune',
      },
      done: 'Removed every unused image.',
    },
  )
  return actions
}

export function ImagesSection({
  engine,
  onBack,
}: {
  engine: AppleContainerEngine
  onBack: () => void
}) {
  const { data: rows, error, refresh } = useLiveData(() => loadImageRows(engine))
  const actions = useScreenActions(engine, refresh)
  const list = rows ?? []
  const navigation = useListNavigation(Math.max(list.length, 1))
  const focusedIndex = Math.min(navigation.focusedIndex, Math.max(list.length - 1, 0))
  const focused = list[focusedIndex]
  const available = imageActions(list, focused)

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

  const totalBytes = list.reduce((total, row) => total + row.image.sizeBytes, 0)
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
            { title: 'TAG', width: 12 },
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
      {!actions.busy && <CommandFooter actions={available} extra={[['↑↓', 'move']]} />}
    </Box>
  )
}
