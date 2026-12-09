import { Box, Text, useInput } from 'ink'
import { type ReactNode, useEffect, useState } from 'react'
import type { ContainerState } from '../../containers/containerState.ts'
import type { RuntimeControl } from '../../engine/runtimeControl.ts'
import { describeCodeSource } from '../../projects/codeSources.ts'
import type { ProjectSettings } from '../../projects/ProjectSettings.ts'
import { describeForwardedPorts, describeTools } from '../../projects/projectSummary.ts'
import { Description } from '../components/Description.tsx'
import { Header } from '../components/Header.tsx'
import { hintWhen, type KeyHint, KeyHints } from '../components/KeyHints.tsx'
import { RuntimeChip } from '../components/RuntimeChip.tsx'
import { useListNavigation } from '../components/useListNavigation.ts'
import { useLiveData } from '../components/useLiveData.ts'
import { containerStateMarker } from '../containerStateDisplay.ts'
import type { Finish } from '../terminal.tsx'
import { colorOrTerminalDefault, colors, symbols } from '../theme.ts'
import { armedMilliseconds, runtimeKey, runtimeKeyOutcome } from './runtimeKey.ts'

export type HomeAction =
  | 'start'
  | 'stop'
  | 'rebuild'
  | 'config'
  | 'ports'
  | 'dotfiles'
  | 'rm'
  | 'new'
  | 'engine'
  | 'runtime-stop'
  | 'runtime-start'
  | 'quit'

export interface HomeChoice {
  action: HomeAction
  projectName?: string
}

interface HomeScreenProps {
  projects: ProjectSettings[]
  states: Map<string, ContainerState>
  runtimeDescription: string
  engineName: string
  control: RuntimeControl
  focusedProjectName?: string | undefined
  finish: Finish<HomeChoice>
}

const actionKeys: Partial<Record<string, HomeAction>> = {
  s: 'stop',
  p: 'ports',
  r: 'rebuild',
  e: 'config',
  d: 'dotfiles',
  x: 'rm',
}

const engineKey = 'c'
interface RuntimeToggle {
  hints: KeyHint[]
  notice: ReactNode
  chip: ReactNode
}

function useRuntimeToggle(
  engineName: string,
  control: RuntimeControl,
  runningProjects: string[],
  finish: Finish<HomeChoice>,
): RuntimeToggle {
  const { data: polled } = useLiveData(() => control.status())
  // ampul only shows this screen once it reached the runtime.
  const status = polled ?? 'running'
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return undefined
    const timer = setTimeout(() => setArmed(false), armedMilliseconds)
    return () => clearTimeout(timer)
  }, [armed])

  useInput((input) => {
    if (input !== runtimeKey) {
      setArmed(false)
      return
    }
    const outcome = runtimeKeyOutcome(status, armed, control.startSteps !== undefined)
    if (outcome === 'arm') setArmed(true)
    else if (outcome === 'stop') finish({ action: 'runtime-stop' })
    else if (outcome === 'start') finish({ action: 'runtime-start' })
  })

  const isArmed = armed && status === 'running'
  const stopLabel = control.stopsRuntime ? `stop ${engineName}` : 'stop every container'
  const hints: KeyHint[] = [
    ...hintWhen(status === 'running', [runtimeKey, stopLabel]),
    ...hintWhen(status === 'stopped' && control.startSteps !== undefined, [
      runtimeKey,
      `start ${engineName}`,
    ]),
  ]

  let notice: ReactNode = null
  if (isArmed) {
    const what = control.stopsRuntime ? `every container and ${control.name}` : 'every container'
    const projects =
      runningProjects.length > 0 ? ` Running projects: ${runningProjects.join(', ')}.` : ''
    notice = (
      <Description color={colors.warning}>
        {`${symbols.warning} Press ${runtimeKey} again to stop ${what}, then quit.${projects} Any other key keeps it running.`}
      </Description>
    )
  } else if (status === 'stopped') {
    notice = (
      <Description color={colors.danger}>
        {`${engineName} is not running, so nothing here works until it starts. ${control.startSteps ? `Press ${runtimeKey} to start ${control.name}.` : (control.startHint ?? '')}`}
      </Description>
    )
  } else if (status === 'starting') {
    notice = <Description color={colors.warning}>{`${control.name} is starting…`}</Description>
  }

  const chip = (
    <RuntimeChip
      engineName={engineName}
      status={polled}
      armedLabel={isArmed ? `${runtimeKey} again to stop` : undefined}
    />
  )
  return { hints, notice, chip }
}

function EmptyState({
  runtime,
  finish,
}: {
  runtime: Omit<RuntimeToggle, 'chip'>
  finish: Finish<HomeChoice>
}) {
  useInput((input, key) => {
    if (key.return || input === 'n') finish({ action: 'new' })
    if (input === engineKey) finish({ action: 'engine' })
    if (key.escape || input === 'q') finish({ action: 'quit' })
  })
  return (
    <Box flexDirection="column">
      <Text>No projects yet.</Text>
      <Text color={colors.muted}>
        A project is a container with your tools, dotfiles and code, ready to work in.
      </Text>
      {runtime.notice}
      <KeyHints
        hints={[
          ['enter', 'create your first project'],
          [engineKey, 'runtime'],
          ...runtime.hints,
          ['q', 'quit'],
        ]}
      />
    </Box>
  )
}

const stopKey = 's'
const stateColumnWidth = 16

function ProjectList({
  projects,
  states,
  focusedProjectName,
  runtime,
  finish,
}: Pick<HomeScreenProps, 'projects' | 'states' | 'focusedProjectName' | 'finish'> & {
  runtime: Omit<RuntimeToggle, 'chip'>
}) {
  const navigation = useListNavigation(
    projects.length,
    Math.max(
      0,
      projects.findIndex((project) => project.name === focusedProjectName),
    ),
  )
  const focusedProject = projects[navigation.focusedIndex]
  const focusedIsRunning =
    focusedProject !== undefined && states.get(focusedProject.name) === 'running'

  useInput((input, key) => {
    if (navigation.handleNavigationKey(input, key) || !focusedProject) return
    const action = actionKeys[input]
    if (key.return) finish({ action: 'start', projectName: focusedProject.name })
    else if (input === 'n') finish({ action: 'new' })
    else if (input === engineKey) finish({ action: 'engine', projectName: focusedProject.name })
    else if (key.escape || input === 'q') finish({ action: 'quit' })
    else if (action && (input !== stopKey || focusedIsRunning)) {
      finish({ action, projectName: focusedProject.name })
    }
  })

  if (!focusedProject) return null
  const nameWidth = Math.max(...projects.map((project) => project.name.length)) + 3
  const hints: KeyHint[] = [
    ['↑↓', 'move'],
    ['enter', 'connect'],
    ...hintWhen(focusedIsRunning, [stopKey, 'stop']),
    ['p', 'ports'],
    ['e', 'configure'],
    ['d', 'push dotfiles'],
    ['r', 'rebuild'],
    ['x', 'remove'],
    ['n', 'new'],
    [engineKey, 'runtime'],
    ...runtime.hints,
    ['q', 'quit'],
  ]
  return (
    <Box flexDirection="column">
      {projects.map((project, index) => {
        const isFocused = index === navigation.focusedIndex
        const state = states.get(project.name) ?? 'missing'
        return (
          <Box key={project.name}>
            <Text color={colors.accent}>{isFocused ? symbols.pointer : ' '} </Text>
            <Box width={nameWidth}>
              <Text
                bold={isFocused}
                {...colorOrTerminalDefault(isFocused ? colors.accent : undefined)}
              >
                {project.name}
              </Text>
            </Box>
            <Box width={stateColumnWidth}>
              <Text color={state === 'running' ? colors.success : colors.muted}>
                {containerStateMarker(state)}
              </Text>
            </Box>
            <Text color={colors.muted} wrap="truncate-end">
              {describeCodeSource(project.codeSource)}
            </Text>
          </Box>
        )
      })}
      <Description>
        {`Tools: ${describeTools(focusedProject)}\nPorts: ${describeForwardedPorts(focusedProject)}`}
      </Description>
      {runtime.notice}
      <KeyHints hints={hints} />
    </Box>
  )
}

export function HomeScreen({
  projects,
  states,
  runtimeDescription,
  engineName,
  control,
  focusedProjectName,
  finish,
}: HomeScreenProps) {
  const runningProjects = [...states]
    .filter(([, state]) => state === 'running')
    .map(([name]) => name)
  const { chip, ...runtime } = useRuntimeToggle(engineName, control, runningProjects, finish)
  return (
    <Box flexDirection="column">
      <Header title="Projects" subtitle={runtimeDescription} aside={chip} />
      {projects.length === 0 ? (
        <EmptyState runtime={runtime} finish={finish} />
      ) : (
        <ProjectList
          projects={projects}
          states={states}
          focusedProjectName={focusedProjectName}
          runtime={runtime}
          finish={finish}
        />
      )}
    </Box>
  )
}
