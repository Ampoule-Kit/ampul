import { Box, Text, useInput } from 'ink'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import type { DetailLine, DiskUsageRow } from '../../../engine/management/inventory.ts'
import {
  type RuntimeControl,
  type RuntimeStatus,
  stepText,
  stopCommandText,
} from '../../../engine/runtimeControl.ts'
import { Description } from '../../components/Description.tsx'
import { useLiveData } from '../../components/useLiveData.ts'
import { colors, symbols } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'

export type RuntimePower = 'stop' | 'start' | 'restart'

interface RuntimeState {
  status: RuntimeStatus
  details: DetailLine[]
  diskUsage: DiskUsageRow[] | undefined
  running: string[]
}

async function loadRuntimeState(
  engine: ContainerEngine,
  management: EngineManagement,
  control: RuntimeControl,
): Promise<RuntimeState> {
  const status = await control.status()
  const isRunning = status === 'running'
  const [details, diskUsage, running] = await Promise.all([
    management.loadDetails(),
    isRunning ? management.loadDiskUsage() : Promise.resolve(undefined),
    isRunning ? engine.runningContainers() : Promise.resolve([]),
  ])
  return { status, details, diskUsage, running }
}

function runningList(running: string[]): string[] {
  return running.length > 0
    ? running.map((name) => `The running container ${name}`)
    : ['No container is running now']
}

export function runtimeActions(
  state: RuntimeState,
  engine: ContainerEngine,
  control: RuntimeControl,
  onPower: (power: RuntimePower) => void,
): ScreenAction[] {
  const { startSteps } = control
  if (state.status === 'stopped') {
    return startSteps
      ? [
          {
            key: 's',
            label: 'start',
            commands: [],
            shown: stepText(startSteps),
            handOff: () => onPower('start'),
            done: '',
          },
        ]
      : []
  }
  if (state.status === 'starting') return []
  const stopped = control.stopsRuntime
    ? `every container and ${control.name}`
    : 'every running container'
  const actions: ScreenAction[] = [
    {
      key: 't',
      label: 'stop',
      commands: [],
      shown: stopCommandText(engine, control, state.running) || undefined,
      refusal:
        !control.stopsRuntime && state.running.length === 0
          ? 'No container is running.'
          : undefined,
      confirmation: {
        title: `Stop ${stopped}? ampul quits afterwards.`,
        removes: runningList(state.running),
        yesLabel: 'Stop',
      },
      handOff: () => onPower('stop'),
      done: '',
    },
  ]
  if (control.stopsRuntime && startSteps) {
    actions.push({
      key: 'r',
      label: 'restart',
      commands: [],
      shown: [stopCommandText(engine, control, state.running), stepText(startSteps)].join(' && '),
      confirmation: {
        title: `Restart ${control.name}? Every container stops with it.`,
        removes: runningList(state.running),
        yesLabel: 'Restart',
      },
      handOff: () => onPower('restart'),
      done: '',
    })
  }
  return actions
}

function UsageLine({ label, total, size, reclaimable }: Record<string, string>) {
  return (
    <Box>
      <Box width={16}>
        <Text color={colors.muted}>{label}</Text>
      </Box>
      <Box width={12}>
        <Text>{total}</Text>
      </Box>
      <Box width={12}>
        <Text>{size}</Text>
      </Box>
      <Text color={colors.muted}>{reclaimable}</Text>
    </Box>
  )
}

const statusColors = {
  running: colors.success,
  starting: colors.warning,
  stopped: colors.danger,
} as const

function RuntimeDetails({ state, control }: { state: RuntimeState; control: RuntimeControl }) {
  const { status, details, diskUsage } = state
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>
        <Text color={statusColors[status]}>
          {status === 'running' ? symbols.running : symbols.stopped} {status}
        </Text>
        <Text color={colors.muted}>
          {'  '}
          {control.name}
        </Text>
      </Text>
      {details.map((line) => (
        <Text key={line.text} color={line.isProblem ? colors.danger : colors.muted}>
          {line.text}
        </Text>
      ))}
      {status === 'stopped' && !control.startSteps && control.startHint && (
        <Text color={colors.warning}>{control.startHint}</Text>
      )}
      {diskUsage && diskUsage.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          <UsageLine label="DISK" total="COUNT" size="SIZE" reclaimable="RECLAIMABLE" />
          {diskUsage.map((row) => (
            <UsageLine
              key={row.kind}
              label={row.kind}
              total={row.count}
              size={row.size}
              reclaimable={row.reclaimable}
            />
          ))}
        </Box>
      )}
    </Box>
  )
}

export function RuntimeSection({
  engine,
  management,
  control,
  onPower,
  onBack,
}: {
  engine: ContainerEngine
  management: EngineManagement
  control: RuntimeControl
  onPower: (power: RuntimePower) => void
  onBack: () => void
}) {
  const {
    data: state,
    error,
    refresh,
  } = useLiveData(() => loadRuntimeState(engine, management, control))
  const actions = useScreenActions(engine, management.commandText, refresh)
  const available = state ? runtimeActions(state, engine, control, onPower) : []

  useInput(
    (input, key) => {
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
      <Text bold>Runtime</Text>
      <Text color={colors.muted}>{control.explanation}</Text>
      {state ? (
        <RuntimeDetails state={state} control={control} />
      ) : (
        <Text color={colors.muted}>Loading…</Text>
      )}
      {error && <Description color={colors.danger}>{error}</Description>}
      {actions.view}
      {!actions.busy && (
        <CommandFooter actions={available} extra={[]} commandText={management.commandText} />
      )}
    </Box>
  )
}
