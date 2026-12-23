import { Box, Text } from 'ink'
import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import { allContainerStates, type ContainerState } from '../containers/containerState.ts'
import { createEngine, diagnoseEngine } from '../engine/engineReadiness.ts'
import { type PortsReport, readReport } from '../forwarding/forwarderFiles.ts'
import { formatPortKeyList } from '../lan/portKeys.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { moduleLabels } from '../modules/moduleSelection.ts'
import type { Problem } from '../problems/Problem.ts'
import { describeCodeSource } from '../projects/codeSources.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { formatPortList } from '../projects/ports.ts'
import { readProjects } from '../projects/projectStore.ts'
import { ProblemView } from '../ui/components/ProblemView.tsx'
import { containerStateColor, containerStateMarker } from '../ui/containerStateDisplay.ts'
import { printElement, printErrorElement } from '../ui/terminal.tsx'
import { colors } from '../ui/theme.ts'
import { withSpinner } from '../ui/withSpinner.tsx'

interface ProjectRow {
  project: ProjectSettings
  state: ContainerState | undefined
  report: PortsReport | undefined
}

interface ProjectOverview {
  rows: ProjectRow[]
  problems: Problem[]
}

const columnGap = 3

function rowFor(project: ProjectSettings, state: ContainerState | undefined): ProjectRow {
  return { project, state, report: state === 'running' ? readReport(project.name) : undefined }
}

async function loadOverview(): Promise<ProjectOverview> {
  const { projects, problems } = readProjects()
  if (projects.length === 0) return { rows: [], problems }
  const diagnosis = await diagnoseEngine(createEngine())
  if (!diagnosis.ready) {
    const rows = projects.map((project) => rowFor(project, undefined))
    return { rows, problems: [...problems, diagnosis.problem] }
  }
  const states = await allContainerStates(diagnosis.engine)
  const rows = projects.map((project) => rowFor(project, states.get(project.name) ?? 'missing'))
  return { rows, problems }
}

function portsText({ report }: ProjectRow): string {
  if (!report) return '–'
  const inUse =
    report.unavailable.length > 0 ? `${formatPortList(report.unavailable)} in use here` : ''
  const onNetwork =
    report.lan.open.length > 0 ? `network ${formatPortKeyList(report.lan.open)}` : ''
  return [formatPortList(report.forwarded), onNetwork, inUse].filter(Boolean).join(', ') || '–'
}

function ProjectTable({ rows }: { rows: ProjectRow[] }) {
  const nameWidth = Math.max(7, ...rows.map((row) => row.project.name.length)) + columnGap
  const stateWidth =
    Math.max(...rows.map((row) => containerStateMarker(row.state).length)) + columnGap
  const portsWidth = Math.max(5, ...rows.map((row) => portsText(row).length)) + columnGap
  return (
    <Box flexDirection="column">
      <Box>
        <Box width={nameWidth} flexShrink={0}>
          <Text bold>PROJECT</Text>
        </Box>
        <Box width={stateWidth} flexShrink={0}>
          <Text bold>STATUS</Text>
        </Box>
        <Box width={portsWidth} flexShrink={0}>
          <Text bold>PORTS</Text>
        </Box>
        <Text bold>CODE</Text>
      </Box>
      {rows.map((row) => {
        const { project, state } = row
        return (
          <Box key={project.name}>
            <Box width={nameWidth} flexShrink={0}>
              <Text color={colors.accent}>{project.name}</Text>
            </Box>
            <Box width={stateWidth} flexShrink={0}>
              <Text color={containerStateColor(state)}>{containerStateMarker(state)}</Text>
            </Box>
            <Box width={portsWidth} flexShrink={0}>
              <Text>{portsText(row)}</Text>
            </Box>
            <Text wrap="truncate-end">{describeCodeSource(project.codeSource)}</Text>
          </Box>
        )
      })}
    </Box>
  )
}

function printJson(rows: ProjectRow[]): void {
  const output = rows.map(({ project, state, report }) => ({
    ...project,
    status: state ?? 'unknown',
    tools: moduleLabels(project, moduleCatalog()),
    forwardedPorts: report?.forwarded ?? [],
    portsInUseOnThisMachine: report?.unavailable ?? [],
    portsOpenToNetwork: report?.lan.open ?? [],
  }))
  process.stdout.write(JSON.stringify(output, null, 2) + '\n')
}

async function run(invocation: Invocation): Promise<number> {
  const { rows, problems } = await withSpinner('Reading project statuses', loadOverview())
  if (invocation.flags.has('json')) {
    printJson(rows)
    for (const problem of problems) printErrorElement(<ProblemView problem={problem} />)
    return 0
  }
  if (rows.length === 0 && problems.length === 0) {
    printElement(
      <Text>
        No projects yet. Create one with <Text color={colors.accent}>ampul new</Text>
      </Text>,
    )
    return 0
  }
  if (rows.length > 0) printElement(<ProjectTable rows={rows} />)
  for (const problem of problems) printElement(<ProblemView problem={problem} />)
  return 0
}

export const listCommand: CommandDefinition = {
  name: 'ls',
  aliases: ['list'],
  summary: 'List your projects, whether they are running, and where their code comes from',
  arguments: [],
  flags: [{ name: 'json', description: 'Print the projects as JSON, for scripts.' }],
  description: [
    'Shows one line per project: its status (running, stopped, or no container), the ports forwarded from its container right now and where its code comes from. Ports open to your network (LAN access) show after the word network, as port/protocol. A port also used by another program on this machine shows as in use here.',
    'When the container engine is not running, the statuses show as unknown and ampul ls explains how to start it.',
  ],
  examples: [
    { command: 'ampul ls', explanation: 'See every project.' },
    { command: 'ampul ls --json | jq -r ".[].name"', explanation: 'Print just the project names.' },
  ],
  seeAlso: ['start', 'new'],
  run,
}
