import type { DetailLine } from '../management/inventory.ts'
import type { DockerCompatibleEngine } from './DockerCompatibleEngine.ts'
import { DockerCompatibleManagement } from './DockerCompatibleManagement.ts'
import { machineStatus } from './podmanControl.ts'
import {
  listPodmanMachines,
  mebibytesAsGigabytes,
  type PodmanMachine,
  usesPodmanMachine,
} from './podmanMachine.ts'

function machineDetail(machine: PodmanMachine): DetailLine {
  const name = `${machine.name}${machine.isDefault ? ' (default)' : ''}`
  const memory = mebibytesAsGigabytes(machine.memoryMebibytes)
  return {
    text: `Machine ${name}: ${machine.cpus} CPUs, ${memory} memory, ${machineStatus(machine)}`,
    isProblem: false,
  }
}

export class PodmanManagement extends DockerCompatibleManagement {
  readonly place = usesPodmanMachine ? 'the Podman machine' : 'this machine'

  constructor(engine: DockerCompatibleEngine) {
    super(engine, 'podman')
  }

  protected override async extraDetails(): Promise<DetailLine[]> {
    if (!usesPodmanMachine) return []
    return (await listPodmanMachines(this.engine)).map(machineDetail)
  }
}
