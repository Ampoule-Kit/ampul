import type { ContainerEngine } from '../ContainerEngine.ts'
import type { HealthCheck } from '../engineDiagnosis.ts'
import {
  listPodmanMachines,
  machineMemoryCommand,
  mebibytesAsGigabytes,
  preferredMachine,
  recommendedMachineMemoryMebibytes,
} from './podmanMachine.ts'

function machineMemoryCheck(machineName: string, memoryMebibytes: number): HealthCheck {
  const memory = mebibytesAsGigabytes(memoryMebibytes)
  if (memoryMebibytes >= recommendedMachineMemoryMebibytes) {
    return { title: 'Podman machine memory', status: 'pass', detail: memory }
  }
  return {
    title: 'Podman machine memory',
    status: 'warn',
    detail: `${memory}. Building images and running projects needs at least ${mebibytesAsGigabytes(recommendedMachineMemoryMebibytes)}; 6–8 GB for larger projects.`,
    fixes: [{ description: 'Give it more memory', command: machineMemoryCommand(machineName) }],
  }
}

export async function podmanMachineHealthChecks(engine: ContainerEngine): Promise<HealthCheck[]> {
  const machine = preferredMachine(await listPodmanMachines(engine))
  return machine ? [machineMemoryCheck(machine.name, machine.memoryMebibytes)] : []
}
