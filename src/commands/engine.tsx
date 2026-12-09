import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { createEngine } from '../engine/engineReadiness.ts'
import { managementFor } from '../engine/management/managementFor.ts'
import { type RuntimeControl, runtimeControlFor } from '../engine/runtimeControl.ts'
import { Problem } from '../problems/Problem.ts'
import {
  EngineScreen,
  type EngineScreenResult,
  type EngineSection,
  engineSectionNames,
} from '../ui/screens/engine/EngineScreen.tsx'
import { showInteractiveScreen } from '../ui/terminal.tsx'
import { applyRuntimePower } from './shared/runtimePower.tsx'

// `service` is what the runtime section was called when only Apple container had it.
const sectionAliases: Record<string, EngineSection> = { service: 'runtime' }

export function showEngineScreen(
  engine: ContainerEngine,
  control: RuntimeControl,
  initialSection?: EngineSection,
): Promise<EngineScreenResult> {
  const management = managementFor(engine)
  return showInteractiveScreen<EngineScreenResult>(
    (finish) => (
      <EngineScreen
        engine={engine}
        management={management}
        control={control}
        initialSection={initialSection}
        finish={finish}
      />
    ),
    () => null,
  )
}

function sectionNamed(engine: ContainerEngine, given: string): EngineSection | undefined {
  const section = sectionAliases[given] ?? engineSectionNames.find((name) => name === given)
  if (section === 'builder' && engine.runtime !== 'apple') return undefined
  return section
}

async function run(invocation: Invocation): Promise<number> {
  // No readiness check: the screen can start the runtime when it is stopped.
  const engine = createEngine()
  if (!invocation.interactive) {
    throw new Problem('ampul engine needs an interactive terminal', {
      explanation: 'It is a screen you move around with the keyboard.',
      fixes: [
        {
          description: `Use ${engine.commandName} directly in scripts`,
          command: `${engine.commandName} ps --all`,
        },
      ],
    })
  }
  const [given] = invocation.positionals
  const section = given ? sectionNamed(engine, given) : undefined
  if (given && !section) {
    const names = engineSectionNames.filter((name) => sectionNamed(engine, name))
    throw new Problem(`'${given}' is not a part of ampul engine`, {
      explanation: `Pick one of ${names.join(', ')}, or leave it out to choose from a list.`,
    })
  }
  const control = await runtimeControlFor(engine)
  const { power } = await showEngineScreen(engine, control, section)
  if (power) await applyRuntimePower(engine, control, power)
  return 0
}

export const engineCommand: CommandDefinition = {
  name: 'engine',
  summary: 'Manage the container runtime: containers, images, volumes, and the runtime itself',
  arguments: [
    {
      name: 'section',
      required: false,
      description:
        'Where to start: containers, images, volumes, runtime, or builder with Apple container. When left out, ampul engine lets you pick.',
    },
  ],
  flags: [],
  description: [
    'Shows everything the container runtime runs, ampul’s and otherwise, and follows it live. It is the same screen as the c key in ampul, and works with Apple container, Podman and Docker.',
    'Containers lists every container with its state and the memory and CPU it uses now, and marks ampul’s projects. You can start, stop and delete one, and read its logs. With Apple container it also shows each container’s address, CPUs and memory limit, and can give back the disk space a container freed.',
    'Images and Volumes list which containers use them. You can delete one that no container uses, or prune those no container uses. Runtime shows whether the runtime runs, its version and disk usage, and starts, stops or restarts it: Apple container’s service, the Podman machine, Docker Desktop, Colima, OrbStack, Rancher Desktop or the Docker service. With Apple container, Builder shows the virtual machine images are built in, and starts, stops or deletes it.',
    'Stopping the runtime stops every container first, and ampul quits afterwards. Every action shows the command it runs, so you can run it yourself. Before deleting anything, or stopping the runtime, it lists what goes and asks first.',
  ],
  examples: [
    { command: 'ampul engine', explanation: 'Pick what to look at.' },
    { command: 'ampul engine volumes', explanation: 'Go straight to the volumes.' },
    { command: 'ampul engine runtime', explanation: 'Start, stop or restart the runtime.' },
  ],
  seeAlso: ['doctor', 'ls'],
  run,
}
