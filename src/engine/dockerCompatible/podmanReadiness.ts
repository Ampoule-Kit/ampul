import { Problem } from '../../problems/Problem.ts'
import { outputLines } from '../../text/lines.ts'
import type { ContainerEngine } from '../ContainerEngine.ts'
import type { EngineFault } from '../engineDiagnosis.ts'
import {
  createMachineCommand,
  listPodmanMachines,
  mebibytesAsGigabytes,
  type PodmanMachine,
  preferredMachine,
  recommendedMachineMemoryMebibytes,
} from './podmanMachine.ts'

export const podmanMachineExplanation =
  'On this system Podman runs containers inside a Linux virtual machine, called the Podman machine.'

export async function diagnosePodmanMachine(
  engine: ContainerEngine,
  errorOutput: string,
): Promise<EngineFault> {
  const machine = preferredMachine(await listPodmanMachines(engine))
  if (!machine) return missingMachineDiagnosis()
  if (!machine.isRunning) return stoppedMachineDiagnosis(machine)
  return unreachableMachineDiagnosis(machine, errorOutput)
}

function missingMachineDiagnosis(): EngineFault {
  return {
    problem: new Problem('There is no Podman machine yet', {
      explanation: `${podmanMachineExplanation} None has been created on this machine.`,
      fixes: [
        {
          description: `Create one with ${mebibytesAsGigabytes(recommendedMachineMemoryMebibytes)} of memory and start it`,
          command: createMachineCommand.join(' '),
        },
      ],
    }),
    repair: {
      offer: 'Create and start a Podman machine now',
      progressTitle: 'Creating and starting the Podman machine',
      command: createMachineCommand,
    },
  }
}

function stoppedMachineDiagnosis(machine: PodmanMachine): EngineFault {
  const command = ['podman', 'machine', 'start', machine.name]
  return {
    problem: new Problem('The Podman machine is not running', {
      explanation: `${podmanMachineExplanation} '${machine.name}' is ${machine.isStarting ? 'still starting' : 'stopped'}.`,
      fixes: [{ description: 'Start it', command: command.join(' ') }],
    }),
    repair: {
      offer: `Start '${machine.name}' now`,
      progressTitle: `Starting the Podman machine '${machine.name}'`,
      command,
    },
  }
}

function unreachableMachineDiagnosis(machine: PodmanMachine, errorOutput: string): EngineFault {
  return {
    problem: new Problem('Podman cannot reach its machine', {
      explanation: `The Podman machine '${machine.name}' is running, but Podman cannot connect to it.`,
      outputTail: outputLines(errorOutput),
      fixes: [
        {
          description: 'Check which connection Podman uses',
          command: 'podman system connection list',
        },
        {
          description: 'Restart the machine',
          command: `podman machine stop ${machine.name} && podman machine start ${machine.name}`,
        },
      ],
    }),
  }
}

export function diagnoseLinuxPodman(errorOutput: string): EngineFault {
  return {
    problem: new Problem('Podman is not working', {
      explanation: 'Podman is installed, but `podman info` fails.',
      outputTail: outputLines(errorOutput),
      fixes: [{ description: 'Run it yourself to see the full error', command: 'podman info' }],
    }),
  }
}
