import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import { allContainerStates } from '../containers/containerState.ts'
import { AppleContainerEngine } from '../engine/apple/AppleContainerEngine.ts'
import { listProjects } from '../projects/projectStore.ts'
import { type HomeAction, type HomeChoice, HomeScreen } from '../ui/screens/HomeScreen.tsx'
import { showInteractiveScreen } from '../ui/terminal.tsx'
import { configCommand } from './config.tsx'
import { showEngineScreen } from './engine.tsx'
import { newProjectCommand } from './newProject.tsx'
import { portsCommand } from './ports.tsx'
import { rebuildCommand } from './rebuild.tsx'
import { removeCommand } from './remove.tsx'
import { setupCommand } from './setup.tsx'
import { connectToEngine } from './shared/engineConnection.tsx'
import { describeRuntime } from './shared/runtimeDescription.ts'
import { startCommand } from './start.tsx'
import { stopCommand } from './stop.tsx'

const commandsByAction: Record<Exclude<HomeAction, 'quit' | 'engine'>, CommandDefinition> = {
  start: startCommand,
  stop: stopCommand,
  rebuild: rebuildCommand,
  config: configCommand,
  ports: portsCommand,
  dotfiles: setupCommand,
  rm: removeCommand,
  new: newProjectCommand,
}

const actionsThatReturnHome = new Set<HomeAction>(['stop', 'ports', 'dotfiles', 'engine'])

export async function runHome(): Promise<number> {
  const engine = await connectToEngine(true)
  const runtimeDescription = await describeRuntime(engine)

  let focusedProjectName: string | undefined
  while (true) {
    const projects = listProjects()
    const states = await allContainerStates(engine)
    const projectToFocus = focusedProjectName
    const choice = await showInteractiveScreen<HomeChoice>(
      (finish) => (
        <HomeScreen
          projects={projects}
          states={states}
          runtimeDescription={runtimeDescription}
          hasEngineScreen={engine instanceof AppleContainerEngine}
          focusedProjectName={projectToFocus}
          finish={finish}
        />
      ),
      () => null,
    )
    if (choice.action === 'quit') return 0
    focusedProjectName = choice.projectName
    if (choice.action === 'engine' && engine instanceof AppleContainerEngine) {
      await showEngineScreen(engine)
      continue
    }
    if (choice.action === 'engine') continue

    const invocation: Invocation = {
      positionals: choice.projectName ? [choice.projectName] : [],
      flags: new Set(choice.action === 'dotfiles' ? ['config-only'] : []),
      interactive: true,
    }
    const exitCode = (await commandsByAction[choice.action].run(invocation)) ?? 0
    if (!actionsThatReturnHome.has(choice.action)) return exitCode
  }
}
