import { Box, Text, useInput } from 'ink'
import type { AppleContainerEngine } from '../../../engine/apple/AppleContainerEngine.ts'
import {
  engineCommands,
  formatBytes,
  loadServiceInfo,
  runningProjectContainers,
  type ServiceInfo,
} from '../../../engine/apple/appleManagement.ts'
import { installKernelCommand } from '../../../engine/apple/appleReadiness.ts'
import { displayPath } from '../../../system/platform.ts'
import { colors, symbols } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'
import { useLiveData } from './useLiveData.ts'

interface ServiceState {
  info: ServiceInfo
  runningProjects: string[]
}

async function loadServiceState(engine: AppleContainerEngine): Promise<ServiceState> {
  const info = await loadServiceInfo(engine)
  return {
    info,
    runningProjects: info.status.running ? await runningProjectContainers(engine) : [],
  }
}

function stopConfirmation(runningProjects: string[], verb: string) {
  return {
    title: `${verb} Apple’s container service? Every container stops with it.`,
    removes:
      runningProjects.length > 0
        ? runningProjects.map((name) => `The running project container ${name}`)
        : ['No ampul project is running, but any other container stops too'],
    yesLabel: verb,
  }
}

export function serviceActions(state: ServiceState): ScreenAction[] {
  if (!state.info.status.running) {
    return [
      {
        key: 's',
        label: 'start',
        commands: [engineCommands.startService()],
        done: 'Apple’s container service is running.',
      },
    ]
  }
  return [
    {
      key: 't',
      label: 'stop',
      commands: [engineCommands.stopService()],
      confirmation: stopConfirmation(state.runningProjects, 'Stop'),
      done: 'Stopped Apple’s container service and every container.',
    },
    {
      key: 'r',
      label: 'restart',
      commands: [engineCommands.stopService(), engineCommands.startService()],
      confirmation: stopConfirmation(state.runningProjects, 'Restart'),
      done: 'Restarted Apple’s container service. Start your projects again with ampul start.',
    },
  ]
}

function UsageLine({ label, total, size, reclaimable }: Record<string, string>) {
  return (
    <Box>
      <Box width={14}>
        <Text color={colors.muted}>{label}</Text>
      </Box>
      <Box width={8}>
        <Text>{total}</Text>
      </Box>
      <Box width={12}>
        <Text>{size}</Text>
      </Box>
      <Text color={colors.muted}>{reclaimable}</Text>
    </Box>
  )
}

function ServiceDetails({ info }: { info: ServiceInfo }) {
  const { status, diskUsage } = info
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>
        <Text color={status.running ? colors.success : colors.danger}>
          {status.running ? symbols.running : symbols.stopped} {status.status}
        </Text>
        <Text color={colors.muted}>
          {'  '}client {status.clientVersion ?? '–'} · service {status.serverVersion ?? '–'}
          {status.hostCpus === undefined ? '' : ` · ${status.hostCpus} CPUs`}
        </Text>
      </Text>
      <Text color={info.hasKernel ? colors.muted : colors.danger}>
        Kernel: {info.hasKernel ? displayPath(info.kernelPath) : 'none installed. Install it with '}
        {!info.hasKernel && <Text bold>{installKernelCommand.join(' ')}</Text>}
      </Text>
      {diskUsage && (
        <Box flexDirection="column" marginTop={1}>
          <UsageLine label="DISK" total="COUNT" size="SIZE" reclaimable="RECLAIMABLE" />
          {(['images', 'containers', 'volumes'] as const).map((kind) => (
            <UsageLine
              key={kind}
              label={kind}
              total={`${diskUsage[kind].total}`}
              size={formatBytes(diskUsage[kind].sizeBytes)}
              reclaimable={formatBytes(diskUsage[kind].reclaimableBytes)}
            />
          ))}
        </Box>
      )}
    </Box>
  )
}

export function ServiceSection({
  engine,
  onBack,
}: {
  engine: AppleContainerEngine
  onBack: () => void
}) {
  const { data: state, error, refresh } = useLiveData(() => loadServiceState(engine))
  const actions = useScreenActions(engine, refresh)
  const available = state ? serviceActions(state) : []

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
      <Text bold>Service</Text>
      <Text color={colors.muted}>
        The background service that runs every container. Disk usage is what images, containers and
        volumes take on this Mac.
      </Text>
      {state ? <ServiceDetails info={state.info} /> : <Text color={colors.muted}>Loading…</Text>}
      {error && <Text color={colors.danger}>{error}</Text>}
      {actions.view}
      {!actions.busy && <CommandFooter actions={available} extra={[]} />}
    </Box>
  )
}
