import { Box, Text, useInput } from 'ink'
import { useEffect, useState } from 'react'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import { logLineCount } from '../../../engine/management/EngineManagement.ts'
import { type ContainerRow, formatOptionalBytes } from '../../../engine/management/inventory.ts'
import { Description } from '../../components/Description.tsx'
import { hintWhen, KeyHints } from '../../components/KeyHints.tsx'
import { useListHeight } from '../../components/useListHeight.ts'
import { useListNavigation } from '../../components/useListNavigation.ts'
import { useLiveData } from '../../components/useLiveData.ts'
import { colors, symbols } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'
import { Table, type TableColumn, type TableRow } from './Table.tsx'

function kindText(row: ContainerRow): string {
  if (row.isBuilder) return 'image builder'
  if (row.projectName) return `ampul project ${row.projectName}`
  return ''
}

function stateCell(row: ContainerRow) {
  return {
    text: `${row.isRunning ? symbols.running : symbols.stopped} ${row.state}`,
    color: row.isRunning ? colors.success : colors.muted,
  }
}

function kindCell(row: ContainerRow) {
  return { text: kindText(row), color: row.projectName ? colors.accent : colors.muted }
}

const sizedColumns: TableColumn[] = [
  { title: 'NAME', width: 26 },
  { title: 'STATE', width: 11 },
  { title: 'IP', width: 15 },
  { title: 'CPUS', width: 6 },
  { title: 'MEMORY', width: 9 },
  { title: 'USAGE', width: 20 },
  { title: 'WHAT', width: 30 },
]

const sharedColumns: TableColumn[] = [
  { title: 'NAME', width: 26 },
  { title: 'STATE', width: 11 },
  { title: 'IMAGE', width: 30 },
  { title: 'USAGE', width: 24 },
  { title: 'WHAT', width: 26 },
]

function tableRow(row: ContainerRow, sizesEachContainer: boolean): TableRow {
  if (sizesEachContainer) {
    return {
      key: row.id,
      cells: [
        row.id,
        stateCell(row),
        row.address ?? '–',
        row.cpus === undefined ? '–' : String(row.cpus),
        formatOptionalBytes(row.memoryLimitBytes),
        row.usage ?? '–',
        kindCell(row),
      ],
    }
  }
  return {
    key: row.id,
    cells: [row.id, stateCell(row), row.image, row.usage ?? '–', kindCell(row)],
  }
}

export function containerActions(row: ContainerRow, management: EngineManagement): ScreenAction[] {
  const { id, isRunning, projectName: project } = row
  const { commands } = management
  const actions: ScreenAction[] = [
    isRunning
      ? {
          key: 's',
          label: 'stop',
          commands: [commands.stopContainer(id)],
          done: `Stopped ${id}.`,
        }
      : {
          key: 's',
          label: 'start',
          commands: [commands.startContainer(id)],
          done: project
            ? `Started ${id}. Run ampul start ${project} to connect and forward its ports.`
            : `Started ${id}.`,
        },
    {
      key: 'd',
      label: 'delete',
      commands: [commands.deleteContainer(id)],
      refusal: row.isBuilder
        ? 'This is the image builder. Stop or delete it in the Builder section.'
        : undefined,
      confirmation: {
        title: `Delete the container ${id}?`,
        removes: [
          project
            ? `The container of the ampul project ${project}, with everything changed inside it, such as cloned repositories. ampul rebuild ${project} creates it again.`
            : `The container ${id}, with everything changed inside it`,
        ],
        yesLabel: 'Delete',
      },
      done: `Deleted ${id}.`,
    },
    { key: 'l', label: 'logs', commands: [commands.containerLogs(id, false)], done: '' },
  ]
  if (isRunning && commands.reclaimDisk) {
    actions.splice(1, 0, {
      key: 'c',
      label: 'reclaim disk',
      commands: [commands.reclaimDisk(id)],
      done: `Gave the disk space ${id} freed back to ${management.place}.`,
    })
  }
  return actions
}

function LogsView({
  management,
  id,
  onBack,
}: {
  management: EngineManagement
  id: string
  onBack: () => void
}) {
  const [boot, setBoot] = useState(false)
  const { data: lines, refresh } = useLiveData(() => management.readLogs(id, boot))
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloads when boot changes
  useEffect(refresh, [boot, refresh])
  const height = useListHeight(12, logLineCount)
  useInput((input, key) => {
    if (key.escape || input === 'q') onBack()
    else if (input === 'b' && management.hasBootLog) setBoot((current) => !current)
  })
  const shown = (lines ?? []).slice(-height)
  return (
    <Box flexDirection="column">
      <Text bold>
        {boot ? 'Boot log' : 'Output'} of {id}
      </Text>
      {lines === undefined ? (
        <Text color={colors.muted}>Loading…</Text>
      ) : shown.length === 0 ? (
        <Text color={colors.muted}>
          Nothing yet. ampul’s containers write little here; their logs are in /tmp/ampul inside.
        </Text>
      ) : (
        shown.map((line, index) => (
          <Text key={`${index}-${line}`} wrap="truncate-end">
            {line}
          </Text>
        ))
      )}
      <Text color={colors.muted}>
        Runs:{' '}
        <Text color={colors.accent}>
          {management.commandText(management.commands.containerLogs(id, boot))}
        </Text>
      </Text>
      <KeyHints
        hints={[
          ...hintWhen(management.hasBootLog, ['b', boot ? 'show the output' : 'show the boot log']),
          ['esc', 'back'],
        ]}
      />
    </Box>
  )
}

export function ContainersSection({
  engine,
  management,
  onBack,
}: {
  engine: ContainerEngine
  management: EngineManagement
  onBack: () => void
}) {
  const { data: rows, error, refresh } = useLiveData(() => management.loadContainers())
  const [logsOf, setLogsOf] = useState<string>()
  const actions = useScreenActions(engine, management.commandText, refresh)
  const list = rows ?? []
  const navigation = useListNavigation(Math.max(list.length, 1))
  const focusedIndex = Math.min(navigation.focusedIndex, Math.max(list.length - 1, 0))
  const focused = list[focusedIndex]
  const focusedActions = focused ? containerActions(focused, management) : []

  useInput(
    (input, key) => {
      if (navigation.handleNavigationKey(input, key)) return
      if (key.escape || input === 'q') {
        onBack()
        return
      }
      const action = focusedActions.find((candidate) => candidate.key === input)
      if (!action || !focused) return
      if (action.key === 'l') setLogsOf(focused.id)
      else actions.start(action)
    },
    { isActive: !actions.busy && logsOf === undefined },
  )

  if (logsOf) {
    return <LogsView management={management} id={logsOf} onBack={() => setLogsOf(undefined)} />
  }
  const { sizesEachContainer } = management
  return (
    <Box flexDirection="column">
      <Text bold>Containers</Text>
      <Text color={colors.muted}>
        {sizesEachContainer
          ? `Every container on ${management.place}, each in its own virtual machine. Memory is the most it may use; usage is what it uses now.`
          : `Every container on ${management.place}, ampul’s and others. Usage is the memory and CPU it uses now.`}
      </Text>
      {rows === undefined && !error ? (
        <Text color={colors.muted}>Loading…</Text>
      ) : (
        <Table
          columns={sizesEachContainer ? sizedColumns : sharedColumns}
          rows={list.map((row) => tableRow(row, sizesEachContainer))}
          focusedIndex={focusedIndex}
          empty="There are no containers."
        />
      )}
      {error && <Description color={colors.danger}>{error}</Description>}
      {actions.view}
      {!actions.busy && (
        <CommandFooter
          actions={focusedActions}
          extra={[['↑↓', 'move']]}
          commandText={management.commandText}
        />
      )}
    </Box>
  )
}
