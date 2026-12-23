import type { ContainerEngine } from '../ContainerEngine.ts'
import {
  type RuntimeControl,
  type RuntimeStatus,
  reachableStatus,
  step,
} from '../RuntimeControl.ts'
import {
  createMachineCommand,
  listPodmanMachines,
  type PodmanMachine,
  preferredMachine,
} from './podmanMachine.ts'
import { podmanMachineExplanation } from './podmanReadiness.ts'

export function machineStatus(machine: PodmanMachine | undefined): RuntimeStatus {
  if (machine?.isStarting) return 'starting'
  return machine?.isRunning ? 'running' : 'stopped'
}

export async function podmanMachineControl(engine: ContainerEngine): Promise<RuntimeControl> {
  const machine = preferredMachine(await listPodmanMachines(engine))
  const explanation = `${podmanMachineExplanation} Stopping it gives its memory back.`
  if (!machine) {
    return {
      name: 'the Podman machine',
      explanation: `${explanation} None has been created yet.`,
      stopsRuntime: false,
      stopSteps: [],
      startSteps: [step(...createMachineCommand)],
      startHint: undefined,
      status: async () => machineStatus(preferredMachine(await listPodmanMachines(engine))),
    }
  }
  return {
    name: `the Podman machine '${machine.name}'`,
    explanation,
    stopsRuntime: true,
    stopSteps: [step('podman', 'machine', 'stop', machine.name)],
    startSteps: [step('podman', 'machine', 'start', machine.name)],
    startHint: undefined,
    status: async () =>
      machineStatus(
        (await listPodmanMachines(engine)).find((candidate) => candidate.name === machine.name),
      ),
  }
}

export function linuxPodmanControl(engine: ContainerEngine): RuntimeControl {
  return {
    name: 'Podman',
    explanation:
      'Podman runs containers without a service in the background, so there is nothing to stop besides the containers.',
    stopsRuntime: false,
    stopSteps: [],
    startSteps: undefined,
    startHint: 'Run podman info to see what is wrong.',
    status: () => reachableStatus(engine),
  }
}
