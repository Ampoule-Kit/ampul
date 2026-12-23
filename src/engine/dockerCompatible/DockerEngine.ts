import type { ImageBuildCommand } from '../ContainerEngine.ts'
import type { EngineFault, HealthCheck } from '../engineDiagnosis.ts'
import type { EngineManagement } from '../management/EngineManagement.ts'
import type { RuntimeControl } from '../RuntimeControl.ts'
import { DockerCompatibleEngine } from './DockerCompatibleEngine.ts'
import { DockerManagement } from './DockerManagement.ts'
import { dockerControl } from './dockerControl.ts'
import { diagnoseDocker } from './dockerReadiness.ts'

export class DockerEngine extends DockerCompatibleEngine {
  protected readonly reachabilityField = '{{.ServerVersion}}'

  protected diagnoseUnreachable(errorOutput: string): EngineFault {
    return diagnoseDocker(errorOutput)
  }

  healthChecks(): Promise<HealthCheck[]> {
    return Promise.resolve([])
  }

  runtimeControl(): Promise<RuntimeControl> {
    return dockerControl(this)
  }

  management(): EngineManagement {
    return new DockerManagement(this)
  }

  // Docker has no stop --all.
  stopContainersArguments(names: string[]): string[] {
    return ['stop', ...names]
  }

  imageBuildCommand(buildArguments: string[]): ImageBuildCommand {
    const [command = 'build', ...rest] = buildArguments
    return {
      arguments: [command, '--progress=plain', ...rest],
      environment: { DOCKER_BUILDKIT: '1' },
    }
  }
}
