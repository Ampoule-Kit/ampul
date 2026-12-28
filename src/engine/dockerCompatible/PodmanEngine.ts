import { buildStageLabel } from '../../containers/naming.ts'
import type { ImageBuildCommand } from '../ContainerEngine.ts'
import type { EngineFault, HealthCheck } from '../engineDiagnosis.ts'
import type { EngineManagement } from '../management/EngineManagement.ts'
import type { RuntimeControl } from '../RuntimeControl.ts'
import { DockerCompatibleEngine } from './DockerCompatibleEngine.ts'
import { PodmanManagement } from './PodmanManagement.ts'
import { linuxPodmanControl, podmanMachineControl } from './podmanControl.ts'
import { podmanMachineHealthChecks } from './podmanHealth.ts'
import { usesPodmanMachine } from './podmanMachine.ts'
import { diagnoseLinuxPodman, diagnosePodmanMachine } from './podmanReadiness.ts'

export class PodmanEngine extends DockerCompatibleEngine {
  protected readonly reachabilityField = '{{.Host.Arch}}'
  private rootless: Promise<boolean> | undefined

  protected diagnoseUnreachable(errorOutput: string): Promise<EngineFault> | EngineFault {
    return usesPodmanMachine
      ? diagnosePodmanMachine(this, errorOutput)
      : diagnoseLinuxPodman(errorOutput)
  }

  healthChecks(): Promise<HealthCheck[]> {
    return usesPodmanMachine ? podmanMachineHealthChecks(this) : Promise.resolve([])
  }

  runtimeControl(): Promise<RuntimeControl> {
    return usesPodmanMachine
      ? podmanMachineControl(this)
      : Promise.resolve(linuxPodmanControl(this))
  }

  management(): EngineManagement {
    return new PodmanManagement(this)
  }

  override isRootlessPodman(): Promise<boolean> {
    this.rootless ??= this.capture(['info', '--format', '{{.Host.Security.Rootless}}']).then(
      ({ stdout }) => stdout.trim() === 'true',
    )
    return this.rootless
  }

  stopContainersArguments(_names: string[]): string[] {
    return ['stop', '--all']
  }

  imageBuildCommand(buildArguments: string[]): ImageBuildCommand {
    return { arguments: buildArguments }
  }

  // Podman has no build cache apart from its images: it keeps every step as an image without a
  // name. Those of a build that is still running are left alone.
  override async removeOldBuildCache(): Promise<void> {
    await this.capture([
      'image',
      'prune',
      '--force',
      '--filter',
      `label=${buildStageLabel}`,
      '--filter',
      'until=1h',
    ])
  }
}
