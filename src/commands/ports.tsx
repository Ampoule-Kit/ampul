import { Box, Text } from 'ink'
import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import { containerState } from '../containers/containerState.ts'
import { readReport } from '../forwarding/forwarderFiles.ts'
import { ensurePortForwarding } from '../forwarding/portForwarding.ts'
import { machineNetworkAddresses } from '../lan/hostAddresses.ts'
import { lanSupport } from '../lan/lanSupport.ts'
import { portRows } from '../lan/portRows.ts'
import { LanStatus } from '../ui/screens/ports/LanStatus.tsx'
import { PortsScreen } from '../ui/screens/ports/PortsScreen.tsx'
import { PortTable } from '../ui/screens/ports/PortTable.tsx'
import { printElement, showInteractiveScreen } from '../ui/terminal.tsx'
import { colors } from '../ui/theme.ts'
import { connectToEngine } from './shared/engineConnection.tsx'
import { selectProject } from './shared/projectSelection.tsx'

async function run(invocation: Invocation): Promise<number> {
  const engine = await connectToEngine(invocation.interactive)
  const project = await selectProject({
    invocation,
    engine,
    commandName: 'ports',
    question: 'Which project’s ports do you want to see?',
  })
  const isRunning = (await containerState(engine, project.name)) === 'running'
  if (isRunning) await ensurePortForwarding(engine, project.name)

  const support = await lanSupport(engine)
  if (!invocation.interactive) {
    const report = readReport(project.name)
    const rows = portRows(report, project.lan)
    printElement(
      <Box flexDirection="column">
        <LanStatus
          projectName={project.name}
          lanSupport={support}
          lan={project.lan}
          report={report}
          isRunning={isRunning}
          address={machineNetworkAddresses()[0] ?? 'this machine’s IP address'}
        />
        {rows.length > 0 ? (
          <PortTable rows={rows} focusedIndex={-1} />
        ) : (
          <Text color={colors.muted}>Nothing listens yet.</Text>
        )}
      </Box>,
    )
    return 0
  }

  await showInteractiveScreen<undefined>(
    (finish) => (
      <PortsScreen
        projectName={project.name}
        isRunning={isRunning}
        lanSupport={support}
        finish={finish}
      />
    ),
    () => null,
  )
  return 0
}

export const portsCommand: CommandDefinition = {
  name: 'ports',
  summary: 'See who can reach each port of a project, and open or close ports to your network',
  arguments: [
    {
      name: 'project',
      required: false,
      description: 'The project whose ports to show. When left out, ampul ports lets you pick one.',
    },
  ],
  flags: [],
  description: [
    'Lists every port an app listens on in the container, TCP and UDP, with who can reach it: this machine at localhost, devices on your network as well, or only the container itself. The list follows the container live.',
    'Press l to turn LAN access on or off. With LAN access on, every port an app listens on at all addresses (0.0.0.0) opens to your network at this machine’s IP address, as soon as the app listens. Devices keep their own IP address, so your app sees who sent each message. Press space on a port, or a range of ports, to close it to your network or open it again. Closed ports stay closed across restarts.',
    'Changes apply to the running container within a second, without restarting or rebuilding it.',
    'On Linux, a project with LAN access shares this machine’s network, so its ports are this machine’s own: the list shows them, and turning LAN access on or off applies when the project is rebuilt.',
    'Without a terminal attached, ampul ports prints the list once.',
  ],
  examples: [
    { command: 'ampul ports api', explanation: 'See and change who can reach the ports of api.' },
    { command: 'ampul ports api | cat', explanation: 'Print the ports of api once.' },
  ],
  seeAlso: ['ls', 'config'],
  run,
}
