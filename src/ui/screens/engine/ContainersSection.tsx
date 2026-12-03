import { Box, Text, useInput } from 'ink'
import { useEffect, useState } from 'react'
import type { AppleContainerEngine } from '../../../engine/apple/AppleContainerEngine.ts'
import {
  type ContainerRow,
  commandText,
  engineCommands,
  formatBytes,
  loadContainerRows,
  logLineCount,
  readLogs,
} from '../../../engine/apple/appleManagement.ts'
import { Description } from '../../components/Description.tsx'
import { KeyHints } from '../../components/KeyHints.tsx'
import { useListHeight } from '../../components/useListHeight.ts'
import { useListNavigation } from '../../components/useListNavigation.ts'
import { colors, symbols } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'
import { Table, type TableRow } from './Table.tsx'
import { useLiveData } from './useLiveData.ts'

const percent = 100

function usageText(row: ContainerRow): string {
  if (!row.stats) return '–'
  const cpu =
    row.stats.cpuFraction === undefined
      ? ''
      : ` · ${Math.round(row.stats.cpuFraction * percent)}% CPU`
  return `${formatBytes(row.stats.memoryUsageBytes)}${cpu}`
}

function kindText(row: ContainerRow): string {
  if (row.container.isBuilder) return 'image builder'
  if (row.projectName) return `ampul project ${row.projectName}`
  return ''
}

function tableRow(row: ContainerRow): TableRow {
  const isRunning = row.container.state === 'running'
  return {
    key: row.container.id,
    cells: [
      row.container.id,
      {
        text: `${isRunning ? symbols.running : symbols.stopped} ${row.container.state}`,
        color: isRunning ? colors.success : colors.muted,
      },
      row.container.address ?? '–',
      String(row.container.cpus),
      formatBytes(row.container.memoryBytes),
      usageText(row),
      { text: kindText(row), color: row.projectName ? colors.accent : colors.muted },
    ],
  }
}

export function containerActions(row: ContainerRow): ScreenAction[] {
  const { id, state } = row.container
  const isRunning = state === 'running'
  const project = row.projectName
  const actions: ScreenAction[] = [
    isRunning
      ? {
          key: 's',
          label: 'stop',
          commands: [engineCommands.stopContainer(id)],
          done: `Stopped ${id}. Its virtual machine is shut down and its memory is back with macOS.`,
        }
      : {
          key: 's',
          label: 'start',
          commands: [engineCommands.startContainer(id)],
          done: project
            ? `Started ${id}. Run ampul start ${project} to connect and forward its ports.`
            : `Started ${id}.`,
        },
    {
      key: 'd',
      label: 'delete',
      commands: [engineCommands.deleteContainer(id)],
      refusal: row.container.isBuilder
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
    { key: 'l', label: 'logs', commands: [engineCommands.containerLogs(id, false)], done: '' },
  ]
  if (isRunning) {
    actions.splice(1, 0, {
      key: 'c',
      label: 'reclaim disk',
      commands: [engineCommands.cleanContainer(id)],
      done: `Gave the disk space ${id} freed back to macOS.`,
    })
  }
  return actions
}

function LogsView({
  engine,
  id,
  onBack,
}: {
  engine: AppleContainerEngine
  id: string
  onBack: () => void
}) {
  const [boot, setBoot] = useState(false)
  const { data: lines, refresh } = useLiveData(() => readLogs(engine, id, boot))
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloads when boot changes
  useEffect(refresh, [boot, refresh])
  const height = useListHeight(12, logLineCount)
  useInput((input, key) => {
    if (key.escape || input === 'q') onBack()
    else if (input === 'b') setBoot((current) => !current)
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
        <Text color={colors.accent}>{commandText(engineCommands.containerLogs(id, boot))}</Text>
      </Text>
      <KeyHints
        hints={[
          ['b', boot ? 'show the output' : 'show the boot log'],
          ['esc', 'back'],
        ]}
      />
    </Box>
  )
}

export function ContainersSection({
  engine,
  onBack,
}: {
  engine: AppleContainerEngine
  onBack: () => void
}) {
  const { data: rows, error, refresh } = useLiveData(() => loadContainerRows(engine))
  const [logsOf, setLogsOf] = useState<string>()
  const actions = useScreenActions(engine, refresh)
  const list = rows ?? []
  const navigation = useListNavigation(Math.max(list.length, 1))
  const focusedIndex = Math.min(navigation.focusedIndex, Math.max(list.length - 1, 0))
  const focused = list[focusedIndex]
  const focusedActions = focused ? containerActions(focused) : []

  useInput(
    (input, key) => {
      if (navigation.handleNavigationKey(input, key)) return
      if (key.escape || input === 'q') {
        onBack()
        return
      }
      const action = focusedActions.find((candidate) => candidate.key === input)
      if (!action || !focused) return
      if (action.key === 'l') setLogsOf(focused.container.id)
      else actions.start(action)
    },
    { isActive: !actions.busy && logsOf === undefined },
  )

  if (logsOf) return <LogsView engine={engine} id={logsOf} onBack={() => setLogsOf(undefined)} />
  return (
    <Box flexDirection="column">
      <Text bold>Containers</Text>
      <Text color={colors.muted}>
        Every container on this Mac, each in its own virtual machine. Memory is the most it may use;
        usage is what it uses now.
      </Text>
      {rows === undefined && !error ? (
        <Text color={colors.muted}>Loading…</Text>
      ) : (
        <Table
          columns={[
            { title: 'NAME', width: 26 },
            { title: 'STATE', width: 11 },
            { title: 'IP', width: 15 },
            { title: 'CPUS', width: 6 },
            { title: 'MEMORY', width: 9 },
            { title: 'USAGE', width: 20 },
            { title: 'WHAT', width: 30 },
          ]}
          rows={list.map(tableRow)}
          focusedIndex={focusedIndex}
          empty="There are no containers."
        />
      )}
      {error && <Description color={colors.danger}>{error}</Description>}
      {actions.view}
      {!actions.busy && <CommandFooter actions={focusedActions} extra={[['↑↓', 'move']]} />}
    </Box>
  )
}
