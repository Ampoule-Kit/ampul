import { Box, Text, useInput } from 'ink'
import { useState } from 'react'
import { machineNetworkAddresses } from '../../../lan/hostAddresses.ts'
import type { LanSupport } from '../../../lan/lanSupport.ts'
import { type PortRow, portRows, toggledClosedPorts } from '../../../lan/portRows.ts'
import { errorMessage } from '../../../problems/errorMessage.ts'
import type { LanSettings } from '../../../projects/ProjectSettings.ts'
import { Description } from '../../components/Description.tsx'
import { Header } from '../../components/Header.tsx'
import { hintWhen, type KeyHint, KeyHints } from '../../components/KeyHints.tsx'
import { useListNavigation } from '../../components/useListNavigation.ts'
import type { Finish } from '../../terminal.tsx'
import { colors, type ThemeColor } from '../../theme.ts'
import { LanStatus } from './LanStatus.tsx'
import { lanToggledText, turningOnRefusal } from './lanToggle.ts'
import { PortTable } from './PortTable.tsx'
import { portsPhrase, rowExplanation } from './portExplanations.ts'
import { useProjectPorts } from './useProjectPorts.ts'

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

export function PortsScreen({ projectName, isRunning, lanSupport, finish }: PortsScreenProps) {
  const { lan, report, changeLan } = useProjectPorts(projectName)
  const [notice, setNotice] = useState<Notice>()
  const address = machineNetworkAddresses()[0] ?? 'this machine’s IP address'

  const rows = portRows(report, lan)
  const navigation = useListNavigation(
    rows.length,
    rows.findIndex((row) => row.canChange),
  )
  const focusedRow = rows[navigation.focusedIndex]

  const update = (change: (current: LanSettings) => LanSettings, message: Notice) => {
    try {
      changeLan(change)
      setNotice(message)
    } catch (error) {
      setNotice({
        text: errorMessage(error),
        color: colors.danger,
      })
    }
  }

  const toggleLanAccess = () => {
    try {
      const enabled = !lan.enabled
      const refusal = enabled ? turningOnRefusal(projectName, lanSupport) : undefined
      if (refusal) {
        setNotice({ text: refusal, color: colors.danger })
        return
      }
      update((current) => ({ ...current, enabled }), {
        text: lanToggledText({ enabled, projectName, isRunning, report, lanSupport }),
        color: enabled ? colors.success : colors.muted,
      })
    } catch (error) {
      setNotice({ text: errorMessage(error), color: colors.danger })
    }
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
        <PortTable rows={rows} focusedIndex={navigation.focusedIndex} />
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
