import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import { AppleContainerEngine } from '../engine/apple/AppleContainerEngine.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { createEngine } from '../engine/engineReadiness.ts'
import { Problem } from '../problems/Problem.ts'
import { isMacOS } from '../system/platform.ts'
import { EngineScreen, type EngineSection } from '../ui/screens/engine/EngineScreen.tsx'
import { showInteractiveScreen } from '../ui/terminal.tsx'

const sectionNames: EngineSection[] = ['containers', 'images', 'volumes', 'builder', 'service']

function notAppleContainer(engine: ContainerEngine): Problem {
  return new Problem('ampul engine is for Apple container', {
    explanation: `It manages the containers, images, volumes, builder and service of Apple’s container, and ampul uses ${engine.displayName}.`,
    fixes: isMacOS
      ? [
          {
            description: 'Use Apple container for one command',
            command: 'AMPUL_RUNTIME=apple ampul engine',
          },
        ]
      : [],
  })
}

export async function showEngineScreen(
  engine: AppleContainerEngine,
  initialSection?: EngineSection,
): Promise<void> {
  await showInteractiveScreen<undefined>(
    (finish) => <EngineScreen engine={engine} initialSection={initialSection} finish={finish} />,
    () => null,
  )
}

async function run(invocation: Invocation): Promise<number> {
  // No readiness check: the screen can start the service when it is stopped.
  const engine = createEngine()
  if (!(engine instanceof AppleContainerEngine)) throw notAppleContainer(engine)
  if (!invocation.interactive) {
    throw new Problem('ampul engine needs an interactive terminal', {
      explanation: 'It is a screen you move around with the keyboard.',
      fixes: [{ description: 'Use container directly in scripts', command: 'container ls --all' }],
    })
  }
  const [given] = invocation.positionals
  const section = sectionNames.find((name) => name === given)
  if (given && !section) {
    throw new Problem(`'${given}' is not a part of ampul engine`, {
      explanation: `Pick one of ${sectionNames.join(', ')}, or leave it out to choose from a list.`,
    })
  }
  await showEngineScreen(engine, section)
  return 0
}

export const engineCommand: CommandDefinition = {
  name: 'engine',
  summary: 'Manage Apple container: containers, images, volumes, the builder and the service',
  arguments: [
    {
      name: 'section',
      required: false,
      description: `Where to start: ${sectionNames.join(', ')}. When left out, ampul engine lets you pick.`,
    },
  ],
  flags: [],
  description: [
    'Shows everything Apple’s container runs on this Mac, ampul’s and otherwise, and follows it live. It is the same screen as the c key in ampul, and it is only there when ampul uses Apple container.',
    'Containers lists every container with its state, address, CPUs, memory limit and the memory and CPU it uses now, and marks ampul’s projects. You can start, stop and delete one, give back the disk space it freed, and read its logs.',
    'Images and Volumes list their size and which containers use them. You can delete one that no container uses, or prune those no container uses. Builder shows the virtual machine images are built in, and starts, stops or deletes it. Service shows the status, version, kernel and disk usage of Apple’s container, and starts, stops or restarts it.',
    'Every action shows the container command it runs, so you can run it yourself. Before deleting anything, or stopping the service, it lists what goes and asks first.',
  ],
  examples: [
    { command: 'ampul engine', explanation: 'Pick what to look at.' },
    { command: 'ampul engine volumes', explanation: 'Go straight to the volumes.' },
  ],
  seeAlso: ['doctor', 'ls'],
  run,
}
