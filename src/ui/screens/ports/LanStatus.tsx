import { Box, Text } from 'ink'
import type { PortsReport } from '../../../forwarding/forwarderFiles.ts'
import { changesNeedRebuild, type LanSupport } from '../../../lan/lanSupport.ts'
import type { LanSettings } from '../../../projects/ProjectSettings.ts'
import { colors, symbols } from '../../theme.ts'

export function rebuildCommandHint(projectName: string): string {
  return `press r in ampul, or run ampul rebuild ${projectName}`
}

function AccessLine({
  isOn,
  address,
  lanSupport,
}: {
  isOn: boolean
  address: string
  lanSupport: LanSupport
}) {
  if (isOn) {
    return (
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
    )
  }
  if (!lanSupport.available) {
    return (
      <Text color={colors.muted}>
        {symbols.stopped} LAN access not available{'  '}
        {lanSupport.reason}
      </Text>
    )
  }
  return (
    <Text color={colors.muted}>
      {symbols.stopped} LAN access off{'  '}Only this machine reaches the apps. Press{' '}
      <Text bold>l</Text> to let devices on your network in.
    </Text>
  )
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
      <AccessLine isOn={lan.enabled} address={address} lanSupport={lanSupport} />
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
