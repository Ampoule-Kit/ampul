import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import { allContainerStates } from '../containers/containerState.ts'
import { readProjects } from '../projects/projectStore.ts'
import { ProblemView } from '../ui/components/ProblemView.tsx'
import { HomeScreen } from '../ui/screens/HomeScreen.tsx'
import type { HomeAction, HomeChoice } from '../ui/screens/homeChoice.ts'
import { printElement, showInteractiveScreen } from '../ui/terminal.tsx'
import { configCommand } from './config.tsx'
import { showEngineScreen } from './engine.tsx'
import { newProjectCommand } from './newProject.tsx'
import { portsCommand } from './ports.tsx'
import { rebuildCommand } from './rebuild.tsx'
import { removeCommand } from './remove.tsx'
import { setupCommand } from './setup.tsx'
import { connectToEngine } from './shared/engineConnection.tsx'
import { describeRuntime } from './shared/runtimeDescription.ts'
import { applyRuntimePower } from './shared/runtimePower.tsx'
import { startCommand } from './start.tsx'
import { stopCommand } from './stop.tsx'

type CommandAction = Exclude<HomeAction, 'quit' | 'engine' | 'runtime-stop' | 'runtime-start'>

const commandsByAction: Record<CommandAction, CommandDefinition> = {
  start: startCommand,
  stop: stopCommand,
  rebuild: rebuildCommand,
  config: configCommand,
  ports: portsCommand,
  dotfiles: setupCommand,
  rm: removeCommand,
  new: newProjectCommand,
}

const actionsThatReturnHome = new Set<HomeAction>(['stop', 'ports', 'dotfiles'])

export async function runHome(): Promise<number> {
  const engine = await connectToEngine(true)
  const [runtimeDescription, control] = await Promise.all([
    describeRuntime(engine),
    engine.runtimeControl(),
  ])

  let focusedProjectName: string | undefined
  while (true) {
    const { projects, problems } = readProjects()
    for (const problem of problems) printElement(<ProblemView problem={problem} />)
    const states = await allContainerStates(engine)
    const projectToFocus = focusedProjectName
    const choice = await showInteractiveScreen<HomeChoice>(
      (finish) => (
        <HomeScreen
          projects={projects}
          states={states}
          runtimeDescription={runtimeDescription}
          engineName={engine.displayName}
          control={control}
          focusedProjectName={projectToFocus}
          finish={finish}
        />
      ),
      () => null,
    )
    if (choice.action === 'quit') return 0
    focusedProjectName = choice.projectName ?? focusedProjectName

    // Nothing in ampul works without the runtime, so stopping it always quits.
    if (choice.action === 'runtime-stop') {
      await applyRuntimePower(engine, control, 'stop')
      return 0
    }
    if (choice.action === 'runtime-start') {
      await applyRuntimePower(engine, control, 'start')
      continue
    }
    if (choice.action === 'engine') {
      const { power } = await showEngineScreen(engine, control)
      if (power && (await applyRuntimePower(engine, control, power))) return 0
      continue
    }

    const invocation: Invocation = {
      positionals: choice.projectName ? [choice.projectName] : [],
      flags: new Set(choice.action === 'dotfiles' ? ['config-only'] : []),
      interactive: true,
    }
    const exitCode = (await commandsByAction[choice.action].run(invocation)) ?? 0
    if (!actionsThatReturnHome.has(choice.action)) return exitCode
  }
}
