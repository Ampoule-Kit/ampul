import { Box, Text, useInput } from 'ink'
import { useEffect, useState } from 'react'
import { type PortsReport, readReport } from '../../forwarding/forwarderFiles.ts'
import { machineNetworkAddresses } from '../../lan/hostAddresses.ts'
import { changesNeedRebuild, type LanSupport, sharedNetworkConflict } from '../../lan/lanSupport.ts'
import {
  type ListensOn,
  type PortReach,
  type PortRow,
  portRows,
  rowPortsText,
  toggledClosedPorts,
} from '../../lan/portRows.ts'
import type { LanSettings } from '../../projects/ProjectSettings.ts'
import { loadProject, saveProject } from '../../projects/projectStore.ts'
import { Description } from '../components/Description.tsx'
import { Header } from '../components/Header.tsx'
import { hintWhen, type KeyHint, KeyHints } from '../components/KeyHints.tsx'
import { useListNavigation } from '../components/useListNavigation.ts'
import type { Finish } from '../terminal.tsx'
import { colors, symbols, type ThemeColor } from '../theme.ts'

interface PortsScreenProps {
  projectName: string
  isRunning: boolean
  lanSupport: LanSupport
  finish: Finish<undefined>
}

interface Notice {
  text: string
  color: ThemeColor
}

const refreshMilliseconds = 700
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

function currentLanSettings(projectName: string, fallback: LanSettings): LanSettings {
  try {
    return loadProject(projectName).lan
  } catch {
    return fallback
  }
}

function saveLanSettings(projectName: string, change: (lan: LanSettings) => LanSettings): void {
  const project = loadProject(projectName)
  saveProject({ ...project, lan: change(project.lan) })
}

function its(row: PortRow): string {
  return row.first === row.last ? 'it' : 'them'
}

function portsPhrase(row: PortRow): string {
  return `${row.first === row.last ? 'port' : 'ports'} ${rowPortsText(row)}/${row.protocol}`
}

function toShareIt(row: PortRow, lan: LanSettings, lanAvailable: boolean): string {
  const listen = 'have your app listen on all addresses (0.0.0.0)'
  if (!lanAvailable) return ''
  return lan.enabled
    ? `To let devices on your network reach ${its(row)}, ${listen}.`
    : `To let devices on your network reach ${its(row)}, ${listen} and turn on LAN access with l.`
}

function sharedNetworkExplanation(row: PortRow, address: string): string {
  const ports = portsPhrase(row)
  if (row.reach === 'network') {
    return `Your app shares this machine’s network, so devices on your network reach ${ports} at ${address}, and this machine at localhost. Your app sees the IP address of each device that connects. To keep ${its(row)} to this machine, have your app listen on localhost (127.0.0.1), or block ${its(row)} in this machine’s firewall.`
  }
  return `Your app listens on ${ports} at localhost (127.0.0.1) only, so only this machine reaches ${its(row)}. To let devices on your network reach ${its(row)}, have your app listen on all addresses (0.0.0.0).`
}

function rowExplanation(
  row: PortRow,
  lan: LanSettings,
  address: string,
  report: PortsReport | undefined,
  lanAvailable: boolean,
): string {
  if (report?.lan.shared) return sharedNetworkExplanation(row, address)
  const ports = portsPhrase(row)
  switch (row.reach) {
    case 'network':
      return `Devices on your network reach ${ports} at ${address}, and this machine at localhost. Your app sees the IP address of each device that connects. Space closes ${its(row)} to your network.`
    case 'opening':
      return `ampul is opening ${ports} to your network.`
    case 'closing':
      return `ampul is closing ${ports} to your network.`
    case 'busy':
      return `Another program on this machine uses ${ports}, so ampul cannot forward ${its(row)}. Stop that program, and ampul tries again within seconds.`
    case 'idle':
      return `You closed ${ports} to your network, and nothing listens on ${its(row)} right now. Space removes the rule, so ${its(row)} open as soon as an app listens.`
    case 'machine':
    case 'container':
      break
  }
  const reachedBy =
    row.reach === 'machine' ? 'only this machine reaches' : 'only the container reaches'
  if (row.closedToNetwork) {
    return `You closed ${ports} to your network, so ${reachedBy} ${its(row)}. Space opens ${its(row)} to your network again.`
  }
  if (row.listensOn === 'loopback') {
    return `Your app listens on ${ports} at localhost (127.0.0.1) only, so ${reachedBy} ${its(row)}. ${toShareIt(row, lan, lanAvailable)}`.trim()
  }
  if (row.reach === 'container' && row.protocol === 'tcp') {
    return `Ports below 1024 and those in ignoredPorts stay inside the container. ${lan.enabled || !lanAvailable ? '' : 'Turn on LAN access with l to let devices on your network reach them.'}`.trim()
  }
  if (row.protocol === 'udp') {
    return lanAvailable
      ? `UDP ports are only shared with your network. Turn on LAN access with l to let devices on your network reach ${ports}.`
      : `UDP ports are only shared with your network, which needs LAN access, so only the container reaches ${ports}.`
  }
  return lanAvailable
    ? `This machine reaches ${ports} at localhost. Turn on LAN access with l to let devices on your network reach ${its(row)} too.`
    : `This machine reaches ${ports} at localhost.`
}

function rebuildCommandHint(projectName: string): string {
  return `press r in ampul, or run ampul rebuild ${projectName}`
}

export function LanStatus({
  projectName,
  lan,
  report,
  isRunning,
  address,
  lanSupport,
}: {
  projectName: string
  lan: LanSettings
  report: PortsReport | undefined
  isRunning: boolean
  address: string
  lanSupport: LanSupport
}) {
  const waitsForRebuild =
    changesNeedRebuild(lanSupport) &&
    isRunning &&
    report !== undefined &&
    lan.enabled !== report.lan.shared
  return (
    <Box flexDirection="column">
      {!lanSupport.available && !lan.enabled ? (
        <Text>
          <Text color={colors.muted}>{symbols.stopped} LAN access not available</Text>
          <Text color={colors.muted}>
            {'  '}
            {lanSupport.reason}
          </Text>
        </Text>
      ) : lan.enabled ? (
        <Text>
          <Text color={colors.success}>{symbols.running} LAN access on</Text>
          <Text color={colors.muted}>
            {'  '}
            {changesNeedRebuild(lanSupport)
              ? 'The apps share this machine’s network: devices reach ports at all addresses at '
              : 'Devices on your network reach the open ports at '}
            <Text color={colors.emphasis}>{address}</Text>
          </Text>
        </Text>
      ) : (
        <Text>
          <Text color={colors.muted}>{symbols.stopped} LAN access off</Text>
          <Text color={colors.muted}>
            {'  '}Only this machine reaches the apps. Press <Text bold>l</Text> to let devices on
            your network in.
          </Text>
        </Text>
      )}
      {waitsForRebuild && (
        <Text color={colors.warning}>
          {symbols.warning} The container still {report.lan.shared ? 'shares' : 'does not share'}{' '}
          this machine’s network. Rebuild it to apply the change: {rebuildCommandHint(projectName)}.
        </Text>
      )}
      {lan.enabled && report?.lan.error && (
        <Text color={colors.danger}>
          {symbols.warning} {report.lan.error}
        </Text>
      )}
      {!isRunning && (
        <Text color={colors.muted}>
          The project is not running. Its ports show up here while it runs, and changes apply when
          it starts.
        </Text>
      )}
    </Box>
  )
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
              <Text bold={isFocused} {...(isFocused ? { color: colors.accent } : {})}>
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

export function PortsScreen({ projectName, isRunning, lanSupport, finish }: PortsScreenProps) {
  const [lan, setLan] = useState(() =>
    currentLanSettings(projectName, { enabled: false, closedPorts: [] }),
  )
  const [report, setReport] = useState(() => readReport(projectName))
  const [notice, setNotice] = useState<Notice>()
  const address = machineNetworkAddresses()[0] ?? 'this machine’s IP address'

  useEffect(() => {
    const timer = setInterval(() => {
      setReport(readReport(projectName))
      setLan((previous) => currentLanSettings(projectName, previous))
    }, refreshMilliseconds)
    return () => clearInterval(timer)
  }, [projectName])

  const rows = portRows(report, lan)
  const navigation = useListNavigation(
    Math.max(rows.length, 1),
    Math.max(
      0,
      rows.findIndex((row) => row.canChange),
    ),
  )
  const focusedIndex = Math.min(navigation.focusedIndex, Math.max(rows.length - 1, 0))
  const focusedRow = rows[focusedIndex]

  const update = (change: (current: LanSettings) => LanSettings, message: Notice) => {
    try {
      saveLanSettings(projectName, change)
      setLan(currentLanSettings(projectName, lan))
      setNotice(message)
    } catch (error) {
      setNotice({
        text: error instanceof Error ? error.message : String(error),
        color: colors.danger,
      })
    }
  }

  const afterRebuild = (state: 'on' | 'off') => {
    const containerMatches = isRunning && report?.lan.shared === (state === 'on')
    if (containerMatches) {
      return `LAN access is ${state} again, which is how the container already runs, so nothing needs a rebuild.`
    }
    return `LAN access is ${state} in the project’s settings. On Linux it changes how the container connects to the network, so it applies when you rebuild the project: ${rebuildCommandHint(projectName)}.`
  }

  const toggleLanAccess = () => {
    if (lan.enabled) {
      update((current) => ({ ...current, enabled: false }), {
        text: changesNeedRebuild(lanSupport)
          ? afterRebuild('off')
          : 'LAN access is off. Only this machine reaches the apps now.',
        color: colors.muted,
      })
      return
    }
    if (!lanSupport.available) {
      const fix = lanSupport.fixes[0]
      setNotice({
        text: `${lanSupport.reason}${fix?.command ? `\nFix: ${fix.command}` : ''}`,
        color: colors.danger,
      })
      return
    }
    const conflict = sharedNetworkConflict(lanSupport, loadProject(projectName))
    if (conflict) {
      setNotice({ text: conflict, color: colors.danger })
      return
    }
    if (changesNeedRebuild(lanSupport)) {
      update((current) => ({ ...current, enabled: true }), {
        text: afterRebuild('on'),
        color: colors.success,
      })
      return
    }
    update((current) => ({ ...current, enabled: true }), {
      text: isRunning
        ? 'LAN access is on. Ports your apps listen on at all addresses open to your network.'
        : 'LAN access is on. It applies when the project starts.',
      color: colors.success,
    })
  }

  const toggleRow = (row: PortRow) => {
    if (!row.canChange) {
      setNotice({
        text: rowExplanation(row, lan, address, report, lanSupport.available),
        color: colors.warning,
      })
      return
    }
    const opening = row.closedToNetwork
    update(
      (current) => ({ ...current, closedPorts: toggledClosedPorts(current.closedPorts, row) }),
      {
        text: `${opening ? 'Opened' : 'Closed'} ${portsPhrase(row)} to your network.`,
        color: opening ? colors.success : colors.muted,
      },
    )
  }

  useInput((input, key) => {
    if (navigation.handleNavigationKey(input, key)) {
      setNotice(undefined)
      return
    }
    if (key.escape || input === 'q') finish(undefined)
    else if (input === 'l') toggleLanAccess()
    else if ((input === ' ' || key.return) && focusedRow) toggleRow(focusedRow)
  })

  const hints: KeyHint[] = [
    ...hintWhen(rows.length > 1, ['↑↓', 'move']),
    ...hintWhen(focusedRow?.canChange === true, [
      'space',
      focusedRow?.closedToNetwork ? 'open to your network' : 'close to your network',
    ]),
    ...hintWhen(lanSupport.available || lan.enabled, [
      'l',
      lan.enabled ? 'turn LAN access off' : 'turn LAN access on',
    ]),
    ['esc', 'back'],
  ]

  return (
    <Box flexDirection="column">
      <Header
        title={`Ports of ${projectName}`}
        subtitle="Who can reach the apps in the container"
      />
      <LanStatus
        projectName={projectName}
        lan={lan}
        report={report}
        isRunning={isRunning}
        address={address}
        lanSupport={lanSupport}
      />
      {rows.length > 0 ? (
        <PortTable rows={rows} focusedIndex={focusedIndex} />
      ) : (
        isRunning && (
          <Box marginTop={1}>
            <Text color={colors.muted}>
              Nothing listens yet. Start your app, and its ports show up here within a second.
            </Text>
          </Box>
        )
      )}
      {notice ? (
        <Description color={notice.color}>{notice.text}</Description>
      ) : (
        focusedRow && (
          <Description>
            {rowExplanation(focusedRow, lan, address, report, lanSupport.available)}
          </Description>
        )
      )}
      <KeyHints hints={hints} />
    </Box>
  )
}
